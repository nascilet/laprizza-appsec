#!/bin/bash
# SYS18 - Tests of laprizza-restore-checks.js on a real MongoDB 7 container with controlled data:
# a consistent data set must pass every check, and each broken rule must be reported by its check.
# Needs Docker and the mongo:7.0.50 image. Usage: ./test_restore_checks.sh
set -uo pipefail
cd "$(dirname "$0")" || exit 1
C=laprizza-checks-test-$$
PASS=0 FAIL=0
ok()  { echo "PASS  $1"; PASS=$((PASS + 1)); }
bad() { echo "FAIL  $1"; FAIL=$((FAIL + 1)); }
trap 'docker rm -f "$C" >/dev/null 2>&1' EXIT

docker run -d --rm --name "$C" --network none mongo:7.0.50 --bind_ip 127.0.0.1 >/dev/null
for _ in $(seq 1 30); do grep -qx 1 <<<"$(docker exec "$C" mongosh --quiet --eval 'db.runCommand({ping:1}).ok' 2>/dev/null)" && break; sleep 1; done
docker cp laprizza-restore-checks.js "$C:/tmp/checks.js" >/dev/null

mongo() { docker exec "$C" mongosh --quiet laprizza --eval "$1" >/dev/null; }
run_checks() { docker exec -e ERASED="${ERASED:-}" "$C" mongosh --quiet laprizza /tmp/checks.js | tail -1; }
failures() { jq -r --arg n "$2" '.checks[] | select(.name == $n) | .failures' <<< "$1"; }

# Consistent data set: two users, a customer, a category, products with allergen and recipe, an image,
# one active kitchen configuration, two orders with their work items, a released and an active marker,
# an active plan with its snapshot and allocation.
reset() {
  mongo '
db.dropDatabase();
db.users.insertMany([{_id:"U1",email:"a@x.pt",roles:["CUSTOMER"]},{_id:"U2",email:"b@x.pt",roles:["ADMIN"]}]);
db.customers.insertOne({_id:"CUS-000001",userId:"U1"});
db.allergens.insertOne({_id:"GLUTEN"});
db.productcategories.insertOne({_id:"PIZZAS"});
db.products.insertMany([{_id:"P1",categoryCode:"PIZZAS",allergenCodes:["GLUTEN"],recipe:{items:[{productId:"P2"}]}},{_id:"P2",categoryCode:"PIZZAS",allergenCodes:[]}]);
db.productimages.insertOne({_id:"I1",productId:"P1"});
db.kitchenconfigurations.insertMany([{_id:"conf-a",isActive:true,revision:1},{_id:"conf-b",isActive:false,revision:1}]);
db.orders.insertMany([
  {_id:"O1",orderNumber:"ORD-1",pizzaCount:1,totalPrice:9.5,status:"READY",readyAt:new Date()},
  {_id:"O2",orderNumber:"ORD-2",pizzaCount:2,totalPrice:19,status:"IN_PREPARATION",readyAt:null}]);
db.pizzaworkitems.insertMany([{_id:"W1",orderId:"O1"},{_id:"W2",orderId:"O2"},{_id:"W3",orderId:"O2"}]);
db.deliverymarkerassignments.insertMany([
  {_id:"M1",markerCode:"07",orderId:"O1",status:"RELEASED"},
  {_id:"M2",markerCode:"07",orderId:"O2",status:"ACTIVE"}]);
db.planninginputsnapshots.insertOne({_id:"S1"});
db.preparationplans.insertOne({_id:"PLN-1",status:"ACTIVE",simulation:false,snapshotId:"S1",workItemIds:["W2","W3"]});
db.planallocations.insertOne({_id:"A1",planId:"PLN-1",workItemId:"W2"});'
}

reset
OUT=$(run_checks)
if jq -e '.passed == true' >/dev/null <<< "$OUT"; then ok "consistent data: every check passes ($(jq '.checks | length' <<< "$OUT") checks)"; else bad "consistent data: $OUT"; fi
[ "$(jq '.counts.orders' <<< "$OUT")" = 2 ] && [ "$(jq '.counts.users' <<< "$OUT")" = 2 ] \
  && ok "counts of every collection are reported" || bad "counts: $(jq -c .counts <<< "$OUT")"

# Each controlled input breaks one rule; the check of that rule must report it, with the id
expect() { # <check name> <mongo statement> [expected id in the sample]
  reset; mongo "$2"
  local out; out=$(run_checks)
  if [ "$(failures "$out" "$1")" -ge 1 ] 2>/dev/null && jq -e '.passed == false' >/dev/null <<< "$out" \
     && { [ -z "${3:-}" ] || jq -e --arg n "$1" --arg id "$3" '.checks[] | select(.name == $n) | .sample | index($id)' >/dev/null <<< "$out"; }; then
    ok "detected: $1"
  else
    bad "not detected: $1 -> $(jq -c --arg n "$1" '.checks[] | select(.name == $n)' <<< "$out")"
  fi
}
expect "required collections are not empty"                  'db.products.deleteMany({})'
expect "every customer belongs to an existing user"           'db.users.deleteOne({_id:"U1"})' CUS-000001
expect "every user has at least one role"                     'db.users.updateOne({_id:"U2"},{$set:{roles:[]}})' U2
expect "user emails are unique"                               'db.users.updateOne({_id:"U2"},{$set:{email:"a@x.pt"}})' a@x.pt
expect "every product belongs to an existing category"        'db.products.updateOne({_id:"P2"},{$set:{categoryCode:"GONE"}})' P2
expect "every product allergen exists"                        'db.allergens.deleteMany({})' P1
expect "every recipe ingredient is an existing product"       'db.products.updateOne({_id:"P1"},{$set:{"recipe.items":[{productId:"GONE"}]}})' P1
expect "every product image belongs to an existing product"   'db.productimages.updateOne({_id:"I1"},{$set:{productId:"GONE"}})' I1
expect "exactly one active kitchen configuration"             'db.kitchenconfigurations.updateOne({_id:"conf-b"},{$set:{isActive:true}})'
expect "exactly one active kitchen configuration"             'db.kitchenconfigurations.updateMany({},{$set:{isActive:false}})'
expect "order numbers are unique"                             'db.orders.updateOne({_id:"O2"},{$set:{orderNumber:"ORD-1"}})' ORD-1
expect "every order has at least one pizza and a positive total" 'db.orders.updateOne({_id:"O2"},{$set:{totalPrice:0}})' O2
expect "every ready order has its ready time"                 'db.orders.updateOne({_id:"O1"},{$set:{readyAt:null}})' O1
expect "every pizza work item belongs to an existing order"   'db.pizzaworkitems.insertOne({_id:"W9",orderId:"GONE"})' W9
expect "every order has one work item per pizza"              'db.pizzaworkitems.deleteOne({_id:"W3"})' O2
expect "every marker assignment belongs to an existing order" 'db.deliverymarkerassignments.updateOne({_id:"M1"},{$set:{orderId:"GONE"}})' M1
expect "at most one active assignment per marker"             'db.deliverymarkerassignments.updateOne({_id:"M1"},{$set:{status:"ACTIVE"}})' 07
expect "no ready order keeps an active marker"                'db.orders.updateOne({_id:"O2"},{$set:{status:"READY",readyAt:new Date()}})' M2
expect "every plan refers to existing work items"             'db.pizzaworkitems.deleteOne({_id:"W2"})' PLN-1
expect "every plan refers to its planning snapshot"           'db.planninginputsnapshots.deleteMany({})' PLN-1
expect "no work item is in two active plans"                  'db.preparationplans.insertOne({_id:"PLN-2",status:"ACTIVE",simulation:false,snapshotId:"S1",workItemIds:["W3"]})' W3
expect "every plan allocation belongs to an existing plan"    'db.planallocations.updateOne({_id:"A1"},{$set:{planId:"GONE"}})' A1

# Erasures: an erased record that came back with the restore is reported; once erased, it passes
reset
OUT=$(ERASED="customers/CUS-000001" run_checks)
[ "$(failures "$OUT" "erased records are absent")" = 1 ] && ok "detected: an erased record that is back" || bad "erased record not detected"
mongo 'db.customers.deleteOne({_id:"CUS-000001"}); db.users.deleteOne({_id:"U1"})'
OUT=$(ERASED="customers/CUS-000001 users/U1" run_checks)
[ "$(failures "$OUT" "erased records are absent")" = 0 ] && [ "$(jq -r '.checks[] | select(.name == "erased records are absent") | .checked' <<< "$OUT")" = 2 ] \
  && ok "erased records absent: 2 checked, 0 failures" || bad "erasure check: $OUT"

# Empty collections (no orders or plans yet) do not fail: the checks count 0 documents
reset
mongo 'db.orders.drop(); db.pizzaworkitems.drop(); db.deliverymarkerassignments.drop(); db.preparationplans.drop(); db.planallocations.drop(); db.planninginputsnapshots.drop()'
OUT=$(run_checks)
jq -e '.passed == true and ([.checks[] | select(.name == "order numbers are unique")][0].checked == 0)' >/dev/null <<< "$OUT" \
  && ok "no orders or plans: checks pass with 0 documents checked" || bad "empty collections: $OUT"

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
