# ADR-0030: Stock Consumption Transition for Customer Orders

**Status:** Accepted

**Decision Scope:** Business Rules and Stock Consistency

## 1. Context and Problem

BCK12 requires the team to "document permitted order/item transitions and stock effects" and states that, "if stock is deducted, do so at one documented business transition only, with duplicate protection; planning and animation never deduct stock". AI07 assumes sufficient ingredients for scheduling, so material shortages must not delay pizza preparation.

Since Sprint 2, stock is withdrawn at a single transition: the explicit confirmation of an operational BOM calculation (AI01), which is protected against confirming the consumption of the same order twice. However, the orders of an operational calculation are typed by the Manager, so stock can be withdrawn for orders that do not exist and for pizzas different from those actually ordered.

With the customer orders introduced in Sprint 3, the team must decide at which business transition stock is withdrawn and how that transition relates to actual orders.

## 2. Decision Drivers

- Withdraw stock at exactly one documented transition, with duplicate protection.
- Ensure that operational consumption corresponds to pizzas that were actually ordered, including personalized pizzas.
- Keep planning, animation, and simulation free of stock effects.
- Avoid placing stock management on the critical path of pizza preparation.
- Reuse the tested AI01 consumption mechanism where possible.

## 3. Considered Alternatives

### Alternative A — Keep the AI01 Confirmation, Restricted to Actual Orders

Keep the explicit confirmation of an operational BOM calculation as the only transition, but accept only existing orders and derive their pizzas from the order-time snapshot.

**Advantages:**
- Reuses an existing, tested mechanism with duplicate protection.
- Ties every withdrawal to pizzas that were actually ordered.
- Keeps pizza preparation independent of stock.

**Disadvantages:**
- Stock is updated by an explicit Manager action, not in real time.
- Changes the operational mode of the existing planning page.

### Alternative B — Withdraw Stock When Each Pizza Is Completed

Withdraw the components of each pizza when its preparation is completed (BCK18).

**Advantages:**
- Follows physical consumption.

**Disadvantages:**
- Places stock updates on the critical path of execution.
- Because scheduling assumes sufficient ingredients, stock could become negative.
- Depends on user stories implemented by other team members.

### Alternative C — Withdraw Stock at Submission

Withdraw stock when the client's order is accepted.

**Advantages:**
- Simple.

**Disadvantages:**
- Rejecting orders because of stock is a rule that the requirements do not define.
- Later corrections to an order would require reversing the withdrawal.

## 4. Decision

The team adopts the **AI01 confirmation as the only stock transition, restricted to actual orders**.

### Transitions Without Stock Effects

Submitting, quoting, planning, executing, animating, and simulating orders never change stock.

### Operational BOM Calculations

An operational BOM calculation accepts only the order numbers of existing orders and must reject typed pizzas. The pizzas and quantities of each order are taken from its order-time snapshot, so personalized pizzas are included and later catalogue changes do not affect the calculation.

Each order line is planned as its own item, identified by the order number, the line, and the pizza size (`<order number>-L<line>_<size>`), and composed of the components and stock units frozen in the order. This identifier follows the format already used by the planning service for pizzas of a given size, so the planning service does not need to change.

Simulated calculations keep their current behaviour and continue to accept typed pizzas.

### Duplicate Protection

The consumption of an order can be confirmed only once, as defined by AI01.

## 5. Rationale

AI01 already provides a single, explicit, and duplicate-protected transition, which satisfies the requirement without introducing new mechanisms.

Restricting it to actual orders closes the gap between operational consumption and the orders that were really placed, which is necessary for the operational and simulated paths to remain clearly separated in Sprint 3.

Using the order-time snapshot ensures that the withdrawn stock matches what the client ordered, including personalized pizzas, which the previous input format could not express.

Keeping stock outside pizza preparation avoids blocking the kitchen workflow on stock updates and respects the assumption of sufficient ingredients.

## 6. Consequences

### Positive

- Every stock withdrawal corresponds to pizzas that were actually ordered.
- Personalized pizzas are covered by the operational BOM calculation.
- Pizza preparation does not depend on stock.
- The planning service contract remains unchanged.

### Negative and Risks

- Stock does not follow the kitchen in real time; the Manager must confirm the consumption.
- The operational mode of the planning page and its API change: the Manager provides order numbers instead of pizzas.
- If an order is never included in a confirmed calculation, its consumption is not recorded.

## 7. Architectural Impact

The BOM calculation service gains read access to orders through the ordering module's repository port.

The planning datasets of an operational calculation include one assembly item per order line, built from the order-time snapshot.

The operational mode of the BOM calculation API and of the planning page accepts order numbers only.

## 8. Validation

The implementation must demonstrate that:

- Submitting an order does not change stock.
- An operational BOM calculation rejects unknown order numbers and typed pizzas.
- An operational BOM calculation uses the composition frozen in the order, including personalized pizzas.
- The consumption of an order can be confirmed only once.
- Simulated calculations continue to work as before and never change stock.
