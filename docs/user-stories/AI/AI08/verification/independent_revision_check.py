#!/usr/bin/env python3
"""Independent check of AI08 revised schedules.

A second implementation, written apart from the Prolog service, that reads a
laprizza.preparation-planning/v1 document with "input" (the new snapshot),
"request" (with "baseline", the previous result) and "result" (the revised
plan with its "revision" section) and checks that:

  1. recorded execution stays fixed (same resource, slot and times);
  2. unstarted work uses the AI07 durations, starts at or after the plan
     origin and the release, cooks after assembly, and no resource or oven
     slot is used twice or while it is unavailable;
  3. the table metrics keep the original confirmation times and the actual
     readiness of completed pizzas;
  4. the revision compares old and new values over the same groups and
     reports the same membership changes, affected pizzas and conflicts.

Usage:
    python3 independent_revision_check.py <scenario.json>

Exit code 0 when everything matches; 1 otherwise.
"""
import json
import os
import sys
from datetime import datetime

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "AI07", "verification"))
from independent_check import durations  # noqa: E402  (AI07 timing rules, also independent of Prolog)

FAR = 10 ** 9


def parse(ts):
    return datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()


def group_of(work_item_id):
    return work_item_id.rsplit("-", 1)[0]


class Snapshot:
    def __init__(self, data):
        self.data = data
        self.items = {w["workItemId"]: (g, w) for g in data["groups"] for w in g["workItems"]}
        self.employees = {r["id"] for r in data["resources"] if r["type"] == "ASSEMBLY_EMPLOYEE"}
        self.capacity = {r["id"]: r["capacity"] for r in data["resources"] if r["type"] == "OVEN"}
        self.blocks = {}
        for b in data["blockingIntervals"]:
            end = FAR if b["endOffsetS"] is None else b["endOffsetS"]
            if b["resourceId"] in self.employees:
                self.blocks.setdefault(b["resourceId"], []).append((b["startOffsetS"], end))
            elif b["resourceId"] in self.capacity:
                cap = self.capacity[b["resourceId"]]
                first = max(1, cap - b["unavailableSlots"] + 1) if b.get("unavailableSlots") else 1
                for slot in range(first, cap + 1):
                    self.blocks.setdefault((b["resourceId"], slot), []).append((b["startOffsetS"], end))

    def key(self, activity):
        if activity["activity"] == "ASSEMBLY":
            return activity["resourceId"] if activity["resourceId"] in self.employees else None
        slot = activity.get("slot")
        if activity["resourceId"] in self.capacity and slot and 1 <= slot <= self.capacity[activity["resourceId"]]:
            return (activity["resourceId"], slot)
        return None

    def recorded(self, work_item_id, kind):
        _, item = self.items[work_item_id]
        for a in (item.get("execution") or {}).get("activities", []):
            if a["activity"] == kind:
                return a
        return None


def check_plan(snap, result, errors):
    rules = snap.data["timingRules"]
    acts = {(a["workItemId"], a["activity"]): a for a in result["activities"]}
    blocked = {b["workItemId"] for b in result["blockedWorkItems"]}

    for wid, (group, item) in snap.items.items():
        assembly_s, cooking_s = durations(item["pizza"], rules)
        for kind, duration in (("ASSEMBLY", assembly_s), ("COOKING", cooking_s)):
            a = acts.get((wid, kind))
            rec = snap.recorded(wid, kind)
            if rec is not None:
                end = rec["endOffsetS"] if rec["endOffsetS"] is not None else rec["startOffsetS"] + duration
                if a is None or not a["fixed"] or (a["resourceId"], a["slot"], a["startOffsetS"], a["endOffsetS"]) != (
                        rec["resourceId"], rec.get("slot"), rec["startOffsetS"], end):
                    errors.append(f"{wid}:{kind} recorded execution was not kept fixed")
                continue
            if item["status"] == "COMPLETED" or wid in blocked:
                continue
            if a is None:
                errors.append(f"{wid}:{kind} is missing from the plan")
                continue
            if a["fixed"]:
                errors.append(f"{wid}:{kind} is marked fixed without recorded execution")
            if a["endOffsetS"] - a["startOffsetS"] != duration:
                errors.append(f"{wid}:{kind} lasts {a['endOffsetS'] - a['startOffsetS']} s instead of {duration} s")
            if item["status"] == "PENDING" and a["startOffsetS"] < max(0, item["releaseOffsetS"], group["confirmedOffsetS"]):
                errors.append(f"{wid}:{kind} starts before the origin or the release")
            if a["startOffsetS"] < 0 and item["status"] == "PENDING":
                errors.append(f"{wid}:{kind} unstarted work planned in the past")
        a, c = acts.get((wid, "ASSEMBLY")), acts.get((wid, "COOKING"))
        if a and c and c["startOffsetS"] < a["endOffsetS"]:
            errors.append(f"{wid} cooks before its assembly ends")

    used = {}
    for a in result["activities"]:
        key = snap.key(a)
        if key is None:
            errors.append(f"{a['activityId']} uses an unknown resource")
            continue
        used.setdefault(key, []).append((a["startOffsetS"], a["endOffsetS"], a["activityId"]))
        if not a["fixed"]:
            for s, e in snap.blocks.get(key, []):
                if a["startOffsetS"] < e and a["endOffsetS"] > s:
                    errors.append(f"{a['activityId']} uses {key} while it is unavailable")
    for key, intervals in used.items():
        intervals.sort()
        for (s1, e1, id1), (s2, e2, id2) in zip(intervals, intervals[1:]):
            if s2 < e1:
                errors.append(f"{id1} and {id2} overlap on {key}")


def ready_times(snap, result):
    ready = {}
    for a in result["activities"]:
        if a["activity"] == "COOKING":
            ready[a["workItemId"]] = a["endOffsetS"]
    for wid, (_, item) in snap.items.items():
        if wid not in ready and item["status"] == "COMPLETED" and item.get("completedOffsetS") is not None:
            ready[wid] = item["completedOffsetS"]
    return ready


def table(group, readies):
    last, first = max(readies), min(readies)
    return {"groupId": group["groupId"], "firstReadyOffsetS": first, "lastReadyOffsetS": last,
            "waitingS": last - group["confirmedOffsetS"], "readinessGapS": last - first}


def check_tables(snap, result, errors):
    ready = ready_times(snap, result)
    expected = []
    for group in snap.data["groups"]:
        ids = [w["workItemId"] for w in group["workItems"]]
        if all(i in ready for i in ids):
            expected.append(table(group, [ready[i] for i in ids]))
    got = [{k: t[k] for k in ("groupId", "firstReadyOffsetS", "lastReadyOffsetS", "waitingS", "readinessGapS")}
           for t in result["tables"]]
    if sorted(got, key=lambda t: t["groupId"]) != sorted(expected, key=lambda t: t["groupId"]):
        errors.append(f"table metrics differ: expected {expected}, got {got}")
    totals = (sum(t["waitingS"] for t in expected), sum(t["readinessGapS"] for t in expected))
    objectives = result["objectives"]
    if (objectives["totalTableWaitingS"], objectives["totalReadinessGapS"]) != totals:
        errors.append(f"objective totals differ: expected {totals}")


def check_revision(snap, baseline, result, errors):
    rev = result["revision"]
    shift = round(parse(snap.data["planOrigin"]) - parse(baseline["planOrigin"]))
    if rev["originShiftS"] != shift:
        errors.append(f"origin shift {rev['originShiftS']} instead of {shift}")

    old = {(a["workItemId"], a["activity"]): (a["resourceId"], a.get("slot"), a["startOffsetS"] - shift,
                                              a["endOffsetS"] - shift)
           for a in baseline["activities"]}
    old_groups = ({t["groupId"] for t in baseline["tables"]} | {a["groupId"] for a in baseline["activities"]}
                  | {group_of(b["workItemId"]) for b in baseline["blockedWorkItems"]}
                  | {group_of(i) for i in baseline["dispatchSequence"]})
    new_groups = {g["groupId"] for g in snap.data["groups"]}
    common = old_groups & new_groups
    old_blocked = {b["workItemId"] for b in baseline["blockedWorkItems"]}

    if sorted(g["groupId"] for g in rev["membershipChanges"]["addedGroups"]) != sorted(new_groups - old_groups):
        errors.append("added groups differ")
    if sorted(g["groupId"] for g in rev["membershipChanges"]["removedGroups"]) != sorted(old_groups - new_groups):
        errors.append("removed groups differ")

    new_tables = {t["groupId"]: t for t in result["tables"]}
    old_tables, new_compared = [], []
    for group in sorted((g for g in snap.data["groups"] if g["groupId"] in common), key=lambda g: g["groupId"]):
        readies = []
        for w in group["workItems"]:
            if (w["workItemId"], "COOKING") in old:
                readies.append(old[(w["workItemId"], "COOKING")][3])
            elif w["status"] == "COMPLETED" and w["workItemId"] not in old_blocked:
                readies.append(w["completedOffsetS"])
            else:
                readies = None
                break
        if readies is None or group["groupId"] not in new_tables:
            continue
        old_tables.append(table(group, readies))
        t = new_tables[group["groupId"]]
        new_compared.append({k: t[k] for k in ("groupId", "firstReadyOffsetS", "lastReadyOffsetS", "waitingS",
                                               "readinessGapS")})
    if rev["comparedGroups"] != [t["groupId"] for t in old_tables]:
        errors.append(f"compared groups differ: {rev['comparedGroups']}")
    if rev["old"]["tables"] != old_tables or rev["new"]["tables"] != new_compared:
        errors.append("old/new tables differ")
    ow, og = sum(t["waitingS"] for t in old_tables), sum(t["readinessGapS"] for t in old_tables)
    nw, ng = sum(t["waitingS"] for t in new_compared), sum(t["readinessGapS"] for t in new_compared)
    verdict = "BETTER" if (nw, ng) < (ow, og) else "WORSE" if (nw, ng) > (ow, og) else "EQUAL"
    expected_diff = {"totalTableWaitingS": nw - ow, "totalReadinessGapS": ng - og, "verdict": verdict}
    if rev["difference"] != expected_diff:
        errors.append(f"difference {rev['difference']} instead of {expected_diff}")

    affected = {}
    for a in result["activities"]:
        if a["fixed"] or a["groupId"] not in common:
            continue
        before = old.get((a["workItemId"], a["activity"]))
        changes = affected.setdefault(a["workItemId"], set())
        if before is None:
            changes.add(f"{a['activity']}_NEWLY_PLANNED")
            continue
        if before[:2] != (a["resourceId"], a.get("slot")):
            changes.add(f"{a['activity']}_REASSIGNED")
        if before[2:] != (a["startOffsetS"], a["endOffsetS"]):
            changes.add(f"{a['activity']}_RESCHEDULED")
    for b in result["blockedWorkItems"]:
        if group_of(b["workItemId"]) in common:
            affected.setdefault(b["workItemId"], set()).add("BLOCKED")
    expected_affected = {k: sorted(v) for k, v in affected.items() if v}
    got_affected = {x["workItemId"]: sorted(x["changes"]) for x in rev["affectedWorkItems"]}
    if got_affected != expected_affected:
        errors.append(f"affected pizzas differ: expected {expected_affected}, got {got_affected}")

    conflicts = set()
    for (wid, kind), (resource, slot, start, end) in old.items():
        if wid not in snap.items:
            continue
        _, item = snap.items[wid]
        unstarted = item["status"] == "PENDING" or (
            item["status"] == "IN_PROGRESS" and kind == "COOKING" and snap.recorded(wid, "COOKING") is None)
        if not unstarted:
            continue
        key = snap.key({"activity": kind, "resourceId": resource, "slot": slot})
        if key is None:
            conflicts.add((wid, kind, "RESOURCE_REMOVED"))
        elif any(start < e and end > s for s, e in snap.blocks.get(key, [])):
            conflicts.add((wid, kind, "RESOURCE_UNAVAILABLE"))
        if start < 0:
            conflicts.add((wid, kind, "START_PASSED"))
    got_conflicts = {(c["workItemId"], c["activity"], c["code"]) for c in rev["baselineConflicts"]}
    if got_conflicts != conflicts:
        errors.append(f"baseline conflicts differ: expected {sorted(conflicts)}, got {sorted(got_conflicts)}")
    if rev["baselineValid"] != (not conflicts):
        errors.append("baselineValid differs")

    return ow, og, nw, ng


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 1
    with open(sys.argv[1], encoding="utf-8") as handle:
        document = json.load(handle)
    snap = Snapshot(document["input"])
    result = document["result"]
    errors = []
    check_plan(snap, result, errors)
    check_tables(snap, result, errors)
    ow, og, nw, ng = check_revision(snap, document["request"]["baseline"], result, errors)
    print(f"compared groups: {', '.join(result['revision']['comparedGroups'])}")
    print(f"old (waiting, gap) = ({ow}, {og}); new = ({nw}, {ng})")
    print(f"affected pizzas: {len(result['revision']['affectedWorkItems'])}; "
          f"baseline conflicts: {len(result['revision']['baselineConflicts'])}")
    if errors:
        for error in errors:
            print("MISMATCH:", error)
        return 1
    print("MATCHES")
    return 0


if __name__ == "__main__":
    sys.exit(main())
