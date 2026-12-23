#!/usr/bin/env python3
"""Independent check of AI07 scheduling results (acceptance criterion 7).

A second implementation of the AI07 model, written apart from the Prolog
service, used to check durations, schedules and table metrics. It reads a
laprizza.preparation-planning/v1 document (docs/contracts) with an "input"
snapshot and, optionally, a "result" to compare against.

Usage:
    python3 independent_check.py <scenario.json> [--algorithm BASELINE|EXHAUSTIVE] [--show-ties]

Exit code 0 when the result in the file (if any) matches; 1 otherwise.
"""
import argparse
import itertools
import json
import sys

FAR = 10 ** 9


def roles_of(pizza, rules):
    roles = []
    for component in pizza["components"]:
        role = rules["componentTypeRoles"].get(component["pizzaComponentTypeCode"])
        if role is None:
            raise ValueError(f"COMPONENT_TYPE_ROLE_MISSING: {component['pizzaComponentTypeCode']}")
        roles.append(role)
    if roles.count("DOUGH") != 1:
        raise ValueError("DOUGH_UNITS_MISSING: a pizza needs exactly one dough entry")
    if pizza["doughUnits"] < 1:
        raise ValueError("DOUGH_UNITS_MISSING: dough units must be positive")
    return roles


def durations(pizza, rules):
    roles = roles_of(pizza, rules)
    d = pizza["doughUnits"]
    a, c = rules["assembly"], rules["cooking"]
    toppings = roles.count("TOPPING")
    cheeses = roles.count("CHEESE")
    assembly = a["doughBaseSeconds"] + a["doughPerUnitSeconds"] * d
    if "SAUCE" in roles:
        assembly += a["sauceBaseSeconds"] + a["saucePerDoughUnitSeconds"] * d
    assembly += a["perToppingOrCheeseEntrySeconds"] * (toppings + cheeses)
    cooking = (c["firstDoughUnitSeconds"] + c["perAdditionalDoughUnitSeconds"] * (d - 1)
               + c["perToppingEntrySeconds"] * toppings)
    return assembly, cooking


class Instance:
    def __init__(self, snapshot):
        self.rules = snapshot["timingRules"]
        self.employees = sorted(r["id"] for r in snapshot["resources"] if r["type"] == "ASSEMBLY_EMPLOYEE")
        self.slots = sorted((r["id"], s) for r in snapshot["resources"] if r["type"] == "OVEN"
                            for s in range(1, r["capacity"] + 1))
        if not self.employees or not self.slots:
            raise ValueError("KITCHEN_RESOURCE_MISSING")
        capacity = {r["id"]: r["capacity"] for r in snapshot["resources"]}
        self.blocks = {}
        for b in snapshot["blockingIntervals"]:
            end = FAR if b["endOffsetS"] is None else b["endOffsetS"]
            if b.get("unavailableSlots"):
                cap = capacity[b["resourceId"]]
                keys = [(b["resourceId"], s) for s in range(cap - b["unavailableSlots"] + 1, cap + 1)]
            elif (b["resourceId"], 1) in self.slots:
                keys = [k for k in self.slots if k[0] == b["resourceId"]]
            else:
                keys = [b["resourceId"]]
            for k in keys:
                self.blocks.setdefault(k, []).append((b["startOffsetS"], end))
        self.items, self.group_of, self.groups = {}, {}, {}
        for g in snapshot["groups"]:
            self.groups[g["groupId"]] = g
            for w in g["workItems"]:
                if w["status"] != "PENDING":
                    raise ValueError("This checker covers pending pizzas only (AI07 demonstration scenarios)")
                asm, cook = durations(w["pizza"], self.rules)
                self.items[w["workItemId"]] = dict(asm=asm, cook=cook, release=max(0, w["releaseOffsetS"]),
                                                   seq=w["acceptanceSequence"], conf=g["confirmedOffsetS"])
                self.group_of[w["workItemId"]] = g["groupId"]

    def baseline(self):
        return sorted(self.items, key=lambda w: (self.items[w]["conf"], self.items[w]["seq"]))


def fit(t, dur, busy):
    moved = True
    while moved:
        moved = False
        for s, e in busy:
            if t < e and t + dur > s:
                t, moved = e, True
    return t


def next_start(busy, after, own):
    starts = [s for s, e in busy if s >= after and (s, e) != own]
    return min(starts) if starts else FAR


def decode(inst, sequence):
    busy = {k: list(inst.blocks.get(k, [])) for k in inst.employees + inst.slots}
    acts = {}
    for w in sequence:
        it = inst.items[w]
        ta, e = min((fit(it["release"], it["asm"], busy[e]), e) for e in inst.employees)
        busy[e].append((ta, ta + it["asm"]))
        tc, k = min((fit(ta + it["asm"], it["cook"], busy[k]), k) for k in inst.slots)
        busy[k].append((tc, tc + it["cook"]))
        acts[w] = dict(asm=[e, ta, ta + it["asm"]], cook=[k, tc, tc + it["cook"]])
    # Readiness alignment, repeated over every group until nothing moves:
    # aligning one group may free idle time that an earlier group can use.
    changed = True
    while changed:
        changed = False
        for g in sorted(inst.groups):
            members = [w for w in sequence if inst.group_of[w] == g]
            target = max(acts[w]["cook"][2] for w in members)
            for w in sorted(members, key=lambda w: (-acts[w]["cook"][2], w)):
                k, cs, ce = acts[w]["cook"]
                if ce < target:
                    end = min(target, next_start(busy[k], cs, (cs, ce)))
                    if end > ce:
                        busy[k].remove((cs, ce)); busy[k].append((cs + end - ce, end))
                        acts[w]["cook"] = [k, cs + end - ce, end]
                        changed = True
                e, s, t = acts[w]["asm"]
                end = min(acts[w]["cook"][1], next_start(busy[e], s, (s, t)))
                if end > t:
                    busy[e].remove((s, t)); busy[e].append((s + end - t, end))
                    acts[w]["asm"] = [e, s + end - t, end]
                    changed = True
    return acts


def check_feasible(inst, acts):
    timeline = {}
    for w, a in acts.items():
        it = inst.items[w]
        e, s1, e1 = a["asm"]; k, s2, e2 = a["cook"]
        assert s1 >= it["release"] and e1 - s1 == it["asm"], (w, "assembly")
        assert s2 >= e1 and e2 - s2 == it["cook"], (w, "cooking")
        timeline.setdefault(e, []).append((s1, e1)); timeline.setdefault(k, []).append((s2, e2))
    for r, intervals in timeline.items():
        intervals = sorted(intervals + inst.blocks.get(r, []))
        for (_, b1), (a2, _) in zip(intervals, intervals[1:]):
            assert b1 <= a2, (r, "overlap")


def metrics(inst, acts):
    tables = []
    for g in sorted(inst.groups):
        ends = [acts[w]["cook"][2] for w in acts if inst.group_of[w] == g]
        conf = inst.groups[g]["confirmedOffsetS"]
        tables.append(dict(groupId=g, firstReadyOffsetS=min(ends), lastReadyOffsetS=max(ends),
                           waitingS=max(ends) - conf, readinessGapS=max(ends) - min(ends)))
    key = (sum(t["waitingS"] for t in tables), sum(t["readinessGapS"] for t in tables))
    makespan = max(a["cook"][2] for a in acts.values())
    return key, tables, makespan


def exhaustive(inst, show_ties=False):
    best, keys = None, {}
    for perm in itertools.permutations(inst.baseline()):
        acts = decode(inst, perm)
        check_feasible(inst, acts)
        key, _, _ = metrics(inst, acts)
        keys.setdefault(key, perm)
        if best is None or key < best[0]:
            best = (key, perm)
    if show_ties:
        min_w = best[0][0]
        print("Distinct readiness gaps among sequences with the minimum total waiting",
              sorted(k for k in keys if k[0] == min_w))
    return list(best[1])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("scenario")
    parser.add_argument("--algorithm")
    parser.add_argument("--show-ties", action="store_true")
    args = parser.parse_args()
    doc = json.load(open(args.scenario, encoding="utf-8"))
    inst = Instance(doc["input"])
    result = doc.get("result")
    algorithm = args.algorithm or (result or {}).get("algorithm", {}).get("id", "EXHAUSTIVE")

    print("Durations (assembly, cooking) in seconds:")
    for w, it in inst.items.items():
        print(f"  {w}: {it['asm']}, {it['cook']}")
    sequence = inst.baseline() if algorithm == "BASELINE" else exhaustive(inst, args.show_ties)
    acts = decode(inst, sequence)
    check_feasible(inst, acts)
    key, tables, makespan = metrics(inst, acts)
    print(f"{algorithm}: sequence {sequence}")
    for t in tables:
        print(f"  {t['groupId']}: first {t['firstReadyOffsetS']}, last {t['lastReadyOffsetS']}, "
              f"waiting {t['waitingS']}, gap {t['readinessGapS']}")
    print(f"  total waiting {key[0]}, total readiness gap {key[1]}, plan finishing time {makespan}")

    if not result or result["algorithm"]["id"] != algorithm:
        return 0
    expected = {(a["workItemId"], a["activity"]): (a["resourceId"], a["slot"], a["startOffsetS"], a["endOffsetS"])
                for a in result["activities"]}
    actual = {}
    for w, a in acts.items():
        actual[(w, "ASSEMBLY")] = (a["asm"][0], None, a["asm"][1], a["asm"][2])
        actual[(w, "COOKING")] = (a["cook"][0][0], a["cook"][0][1], a["cook"][1], a["cook"][2])
    objectives = result["objectives"]
    ok = (expected == actual and result["dispatchSequence"] == sequence
          and (objectives["totalTableWaitingS"], objectives["totalReadinessGapS"]) == key
          and objectives["makespanS"] == makespan
          and all(any(t["groupId"] == r["groupId"] and t["waitingS"] == r["waitingS"]
                      and t["readinessGapS"] == r["readinessGapS"] for t in tables) for r in result["tables"]))
    print("Result in the file:", "MATCHES" if ok else "DOES NOT MATCH")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
