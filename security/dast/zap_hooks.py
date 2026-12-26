# Hooks for ZAP's packaged scans (--hook). Their rule file (zap-rules.tsv) sets an action per
# rule id, but one rule can raise alerts of different weight: 40014 is a stored XSS in an HTML
# page (40014-1) or the same characters returned inside JSON (40014-2). Alerts whose reference
# is listed here are grouped under that reference, so zap-rules.tsv can treat it on its own
# while the rule id keeps its action for every other alert.
SPLIT_BY_ALERT_REF = {'40014-2'}


def zap_get_alerts_wrap(alert_dict):
    # ZAP ignores what a one-argument hook returns, so the dictionary is changed in place
    for plugin_id in list(alert_dict):
        kept = []
        for alert in alert_dict[plugin_id]:
            reference = alert.get('alertRef')
            if reference in SPLIT_BY_ALERT_REF:
                alert_dict.setdefault(reference, []).append(alert)
            else:
                kept.append(alert)
        if kept:
            alert_dict[plugin_id] = kept
        else:
            del alert_dict[plugin_id]
    return alert_dict
