"""Validate the DFDV research evidence offline with Python's standard library."""

import argparse
import json
from datetime import date
from decimal import Decimal, DecimalException
from graphlib import TopologicalSorter
from itertools import product
from pathlib import Path
from urllib.parse import urlsplit


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f"Duplicate JSON identifier {key}")
        result[key] = value
    return result


def iso_date(value):
    require(date.fromisoformat(value).isoformat() == value, f"Expected ISO date: {value}")


def number(value):
    return type(value) is int or isinstance(value, Decimal) and value.is_finite()


def growth(start, end):
    return 100 * (end / start - 1)


def gross_growth(opening_assets, closing_assets, opening_shares, closing_shares):
    return growth(opening_assets / opening_shares, closing_assets / closing_shares)


def net_sol(after_borrowing, cash, stablecoins, securities, principal, other_debt, preferred, price):
    dollars = cash + stablecoins + securities - principal - other_debt - preferred
    return after_borrowing + dollars / price


CALCULATIONS = {
    "difference": lambda left, right: left - right,
    "sum": lambda *values: sum(values),
    "growth": growth,
    "per_share": lambda assets, shares: assets / shares,
    "rounding_lower": lambda midpoint, increment: midpoint - increment / 2,
    "rounding_upper": lambda midpoint, increment: midpoint + increment / 2 - 1,
    "gross_growth": gross_growth,
    "break_even": lambda opening_sps, closing_shares: opening_sps * closing_shares,
    "deduct_sol": lambda assets, borrowed: assets - borrowed,
    "product": lambda quantity, price: quantity * price,
    "less_two_claims": lambda amount, first, second: amount - first - second,
    "pre_issuance_zero": lambda issued: Decimal(0),
    "borrow_effect": lambda opening_debt, closing_debt, shares: (opening_debt - closing_debt) / shares,
    "partial_aug": lambda assets, cash, principal, price: assets + (cash - principal) / price,
    "partial_sep": lambda assets, principal, chad, price: assets - (principal + chad) / price,
    "net_sol": net_sol,
    "implied_net_growth": lambda reported, opening, closing: 100 * ((1 + reported / 100) * closing / opening - 1),
}

SOL, EQUIV, SHARES, SPS = "sol", "sol_equivalent", "shares", "sol_equivalent_per_share"
USD, PRICE, PERCENT, POINTS = "usd", "usd_per_sol", "percent", "percentage_points"
SIGNATURES = {
    "per_share": ((EQUIV, SHARES), SPS),
    "rounding_lower": ((SHARES, SHARES), SHARES),
    "rounding_upper": ((SHARES, SHARES), SHARES),
    "gross_growth": ((EQUIV, EQUIV, SHARES, SHARES), PERCENT),
    "break_even": ((SPS, SHARES), EQUIV),
    "deduct_sol": ((EQUIV, SOL), EQUIV),
    "less_two_claims": ((USD, USD, USD), USD),
    "pre_issuance_zero": ((SHARES,), USD),
    "borrow_effect": ((SOL, SOL, SHARES), SPS),
    "partial_aug": ((EQUIV, USD, USD, PRICE), EQUIV),
    "partial_sep": ((EQUIV, USD, USD, PRICE), EQUIV),
    "net_sol": ((EQUIV, USD, USD, USD, USD, USD, USD, PRICE), EQUIV),
    "implied_net_growth": ((PERCENT, SHARES, SHARES), PERCENT),
}
VERIFIED = {"SOURCE_VERIFIED", "REPRODUCED"}
NET_RESULTS = {"net_sol_aug", "net_sol_sep", "net_sps_aug", "net_sps_sep", "net_sps_growth_reproduced"}


def check_units(method, inputs, output):
    if method in SIGNATURES:
        valid = (inputs, output) == SIGNATURES[method]
    elif method == "difference":
        valid = len(inputs) == 2 and inputs[0] == inputs[1]
        valid = valid and output == (POINTS if inputs[0] == PERCENT else inputs[0])
    elif method == "growth":
        valid = len(inputs) == 2 and inputs[0] == inputs[1] and output == PERCENT
    elif method == "sum":
        valid = len(inputs) >= 2 and all(unit == output for unit in inputs)
    else:
        valid = inputs in {(SOL, PRICE), (SHARES, "usd_per_share")} and output == USD
    require(valid, f"Invalid units for {method}: {inputs} -> {output}")


def check_structure(data):
    require(data["schemaVersion"] == 1, "Unsupported research schema")
    require(data["researchId"] and data["researchQuestion"] and data["company"]["ticker"] == "DFDV",
            "Missing DFDV research identity")
    iso_date(data["reviewedOn"])
    periods, sources, metrics = (data[key] for key in ("periods", "sources", "metrics"))
    tolerances = data["absoluteTolerances"]
    require(periods and sources and metrics, "Empty evidence registry")
    require(set(data["methods"]) == set(CALCULATIONS), "Method registry disagrees with calculator")
    require(set(tolerances) == {SOL, EQUIV, SHARES, SPS, USD, PRICE, "usd_per_share", PERCENT, POINTS},
            "Unsupported tolerance units")
    require(all(number(value) and value >= 0 for value in tolerances.values()), "Invalid tolerance")
    for period in periods.values():
        if set(period) == {"asOf"}:
            iso_date(period["asOf"])
        else:
            require(set(period) == {"startDate", "endDate"}, "Malformed period")
            iso_date(period["startDate"])
            iso_date(period["endDate"])
            require(period["startDate"] <= period["endDate"], "Reversed period")
    for key, source in sources.items():
        iso_date(source["publicationDate"])
        url = urlsplit(source["url"])
        require(url.scheme == "https" and url.netloc == "www.sec.gov", f"Invalid primary source {key}")
        require(all(source[field] for field in ("title", "publisher", "filingType", "sections")),
                f"Missing source metadata for {key}")

    graph = TopologicalSorter()
    for key, record in metrics.items():
        value, unit = record["value"], record["unit"]
        origin, status = record["origin"], record["verification"]
        method, inputs = record.get("method"), record.get("inputs", [])
        require(record["period"] in periods and unit in tolerances and record["precision"],
                f"Missing or invalid metric metadata: {key}")
        require(all(ref["id"] in sources and ref["section"] for ref in record.get("sourceRefs", [])),
                f"Unresolved source reference: {key}")
        require(isinstance(inputs, list) and all(dependency in metrics for dependency in inputs),
                f"Unresolved calculation dependency: {key}")
        require(bool(method) == bool(inputs), f"Missing method or dependencies: {key}")
        if method:
            require(method in CALCULATIONS, f"Unknown calculation method: {key}")
            check_units(method, tuple(metrics[dep]["unit"] for dep in inputs), unit)
        if value is None:
            require(origin is None and status == "UNAVAILABLE" and record["reason"]
                    and record["precision"] == "unavailable", f"Unexplained null: {key}")
        else:
            require(number(value) and record["precision"] != "unavailable", f"Invalid value: {key}")
            require(unit != SHARES or value == int(value), f"Non-integer share count: {key}")
            if origin == "REPORTED":
                require(status == "SOURCE_VERIFIED" and record["sourceRefs"] and not method,
                        f"Reported evidence was reclassified: {key}")
            elif origin == "ASSUMPTION":
                require(status == "ASSUMED" and not method and record["note"], f"Unlabelled assumption: {key}")
            else:
                require(method and origin in {"CALCULATED", "RECONSTRUCTED", "INFERRED"}
                        and status in {"REPRODUCED", "PARTIALLY_VERIFIED"}, f"Invalid derivation: {key}")
                if origin == "INFERRED":
                    require(status == "PARTIALLY_VERIFIED", f"Inference promoted to verified: {key}")
        graph.add(key, *inputs)
    return list(graph.static_order())


def calculate(data, order):
    metrics, periods = data["metrics"], data["periods"]
    values, failures = {}, []
    passes = skips = 0
    for key in order:
        record = metrics[key]
        expected, method = record["value"], record.get("method")
        if not method:
            values[key] = Decimal(expected) if expected is not None else None
            continue
        dependencies = record["inputs"]
        inputs = [values[dep] for dep in dependencies]
        values[key] = None
        try:
            unresolved = any(value is None for value in inputs)
            if key in NET_RESULTS:
                unresolved |= any(metrics[dep]["verification"] not in VERIFIED for dep in dependencies)
            if unresolved:
                require(expected is None, "an input is unavailable or unverified")
                print(f"SKIP {key}: {record['reason']}")
                skips += 1
                continue
            if method == "pre_issuance_zero":
                issue_date = periods[metrics[dependencies[0]]["period"]]["asOf"]
                require(periods[record["period"]]["asOf"] < issue_date and inputs[0] > 0,
                        "the initial issuance does not postdate this balance")
            if method in {"per_share", "net_sol", "partial_aug", "partial_sep", "borrow_effect"}:
                require(inputs[-1] > 0, "denominator must be positive")
            if method in {"rounding_lower", "rounding_upper", "gross_growth", "implied_net_growth"}:
                require(all(value > 0 for value in inputs[-2:]), "share counts and increments must be positive")
            result = CALCULATIONS[method](*inputs)
            require(expected is not None, "result is computable but the expected value is still null")
            tolerance = data["absoluteTolerances"][record["unit"]]
            require(result.is_finite() and abs(result - Decimal(expected)) <= tolerance,
                    f"calculated {result}, expected {expected} within {tolerance}")
        except (ValueError, DecimalException, TypeError) as error:
            failures.append(f"{key}: {error}")
            print(f"FAIL {failures[-1]}")
        else:
            values[key] = result
            passes += 1
            print(f"PASS {key}: {expected} {record['unit']}")
    return values, passes, skips, failures


def check_reconciliations(data, values):
    metrics, periods = data["metrics"], data["periods"]
    comparison = periods[data["comparisonPeriod"]]
    snapshots = data["snapshots"]
    require([item["asOf"] for item in snapshots] == [comparison["startDate"], comparison["endDate"]],
            "Historical dates do not align")
    for snap in snapshots:
        date_fields = {key: snap[key] for key in (
            "treasury", "adjustedShares", "grossSps", "solBorrowings", "netAfterSolBorrowings",
            "postBorrowingSps", "netSol", "netSps",
        )}
        date_fields.update({key: metric for key, metric in snap["netInputs"].items() if key != "price"})
        require(periods[snap["period"]]["asOf"] == snap["asOf"]
                and all(metrics[key]["period"] == snap["period"] for key in date_fields.values()),
                "Snapshot has a mismatched date")
        require(snap["netInputs"]["price"] == "net_reference_price", "Net model uses a mismatched price")
        require(metrics[snap["grossSps"]]["inputs"] == [snap["treasury"], snap["adjustedShares"]],
                "Gross SPS does not use the historical inputs")
        require(values[snap["treasury"]] > 0 and values[snap["adjustedShares"]] > 0,
                "Historical holdings and adjusted shares must be positive")
    movement = data["treasuryMovement"]
    require(movement["opening"] == snapshots[0]["treasury"] and movement["closing"] == snapshots[1]["treasury"],
            "Treasury bridge endpoints disagree with the comparison")
    previous_date = comparison["startDate"]
    balance = values[movement["opening"]]
    for step in movement["steps"]:
        span = periods[step["period"]]
        require(previous_date == span["startDate"] and previous_date < span["endDate"]
                and span["endDate"] == periods[metrics[step["closing"]]["period"]]["asOf"]
                and step["period"] == metrics[step["delta"]]["period"], "Treasury bridge date mismatch")
        balance += values[step["delta"]]
        require(balance == values[step["closing"]], "Treasury bridge does not close")
        previous_date = span["endDate"]
    require(previous_date == comparison["endDate"] and balance == values[movement["closing"]]
            and balance - values[movement["opening"]] == values[movement["netDelta"]],
            "Comparison treasury bridge does not close")
    require(sum(values[step["knownPurchase"]] for step in movement["steps"] if "knownPurchase" in step)
            + values[movement["netUnattributed"]] == values[movement["netDelta"]],
            "Treasury attribution residual does not reconcile")
    require(all(metrics[movement[key]]["value"] is None for key in ("unknownGrossInflows", "unknownGrossReductions")),
            "Unresolved gross movements must stay unavailable")
    analysis = data["analysis"]
    for group in ("gross", "counterfactual", "breakEven", "financing"):
        require(analysis[group] and all(key in metrics for key in analysis[group]), f"Unresolved {group} references")
    sensitivity = analysis["sensitivity"]
    require(sensitivity["increment"] in metrics and sensitivity["base"] in metrics
            and sensitivity["reconstructedGrowth"] in metrics, "Unresolved sensitivity reference")
    aug_range, sep_range = ([values[key] for key in sensitivity[field]]
                            for field in ("augustRange", "septemberRange"))
    opening = values[snapshots[0]["treasury"]]
    closing = values[snapshots[1]["treasury"]]
    reconstructed = values[sensitivity["reconstructedSeptember"]]
    cases = [gross_growth(opening, closing, a, b) for a, b in product(aug_range, sep_range)]
    reconstructed_cases = [gross_growth(opening, closing, a, reconstructed) for a in aug_range]
    for field, figures in (("grossGrowthRange", cases), ("reconstructedGrowthRange", reconstructed_cases)):
        require([values[key] for key in sensitivity[field]] == [min(figures), max(figures)],
                f"Sensitivity extrema do not match all corners: {field}")
    require(min(sep_range) <= reconstructed <= max(sep_range), "September share count does not round as disclosed")
    require(values["q3_common_close"] == values["common_shares_sep"]
            and values["q3_rsu_vesting"] == values["employee_shares_issued"], "Equity roll-forward mismatch")
    net = analysis["netSps"]
    reported, independent = metrics[net["reported"]], metrics[net["independent"]]
    require(reported["origin"] == "REPORTED" and reported["verification"] == net["claimVerification"]
            and net["methodologySourceId"] in {ref["id"] for ref in reported["sourceRefs"]}
            and net["methodologySection"] and all(key in metrics for key in net["partialNetSol"]),
            "Issuer net claim metadata mismatch")
    if net["reproduction"] == "UNAVAILABLE":
        require(independent["value"] is None and all(values[key] is None for key in NET_RESULTS),
                "Unreproduced net SPS was promoted to a result")
    market = analysis["marketComparison"]
    require(market["methodologySourceId"] in data["sources"] and all(
        key in metrics for key in [market["augustPrice"], market["septemberPrice"],
                                   *market["julyNoteMarks"], *market["reportedResults"]]),
        "Unresolved market-price comparison reference")
    for gap in data["evidenceGaps"]:
        require(gap["resolution"] and all(key in metrics for key in gap["metricIds"]), "Unresolved gap reference")


def check_manual_handoff(data):
    handoff = data["manualVerificationHandoff"]
    measures = {
        "sol_holdings": ("SOL", EQUIV),
        "adjusted_common_shares": ("shares", SHARES),
        "net_sol_per_share_constant_price": ("percent", PERCENT),
    }
    seen = set()
    for record in handoff["records"]:
        metric = data["metrics"][record["metricId"]]
        period = data["periods"][metric["period"]]
        key = (record["companyId"], record["measure"], record["measuredAt"], record["value"])
        require(key not in seen and record["companyId"] == "dfdv", f"Invalid manual registry key: {key}")
        seen.add(key)
        iso_date(record["verifiedAt"])
        require(record["measuredAt"] == (period.get("asOf") or period["endDate"])
                and record["verifiedAt"] >= record["measuredAt"], f"Manual date mismatch: {key}")
        require(metric["origin"] == "REPORTED" and metric["verification"] == "SOURCE_VERIFIED"
                and (record["unit"], metric["unit"]) == measures[record["measure"]]
                and isinstance(record["value"], str) and Decimal(record["value"]) == metric["value"]
                and record["note"], f"Manual record does not match a filing input: {key}")
        passage = handoff["passages"][record["passageId"]]
        require(passage["text"] and passage["locator"]
                and passage["sourceId"] in {ref["id"] for ref in metric["sourceRefs"]},
                f"Manual filing passage mismatch: {key}")
        if "datePassageId" in record:
            date_passage = handoff["passages"][record["datePassageId"]]
            require(date_passage["text"] and date_passage["locator"]
                    and date_passage["sourceId"] == passage["sourceId"], f"Manual date passage mismatch: {key}")
    expected_inputs = {"treasury_aug", "treasury_sep", "adjusted_shares_aug",
                       "adjusted_shares_sep", "net_sps_growth_reported"}
    require(len(seen) == len(expected_inputs)
            and {record["metricId"] for record in handoff["records"]} == expected_inputs,
            "Manual handoff does not cover the benchmark filing inputs")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path, nargs="?", default=Path(__file__).with_name("dfdv-evidence.json"))
    args = parser.parse_args()
    try:
        data = json.loads(args.evidence.read_text(encoding="utf-8"), parse_float=Decimal,
                          object_pairs_hook=unique_object, parse_constant=lambda value: Decimal(value))
        order = check_structure(data)
        print(f"PASS structure: {len(order)} metrics, {len(data['sources'])} primary sources")
        values, passes, skips, failures = calculate(data, order)
        if not failures:
            check_reconciliations(data, values)
            check_manual_handoff(data)
            print("PASS snapshot dates, treasury and equity roll-forwards, sensitivity bounds, and net SPS status")
            print("PASS manual handoff: five source-verified filing inputs with matching dates, units and provenance")
        print(f"{passes} arithmetic checks passed, {skips} skipped, {len(failures)} failed.")
        return bool(failures)
    except (ValueError, TypeError, KeyError, OSError, DecimalException) as error:
        print(f"FAIL {error}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
