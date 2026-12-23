// SYS18 - Integrity and business checks run by mongosh on the restored copy of "laprizza".
// Prints one JSON object: the number of documents of every collection and, for every check, how
// many documents were checked, how many broke the rule, and up to 5 of their ids.
// ERASED (environment): "<collection>/<id>" pairs from the erasure register, separated by spaces.

const checks = [];

function check(name, checked, broken) {
  checks.push({ name, checked, failures: broken.length, sample: broken.slice(0, 5).map(String) });
}

// Ids of the documents of "from" whose "field" (a value or an array) points to no document of "to"
function orphans(from, field, to, toField = '_id', filter = {}) {
  return db.getCollection(from).aggregate([
    { $match: filter },
    { $unwind: { path: '$' + field, preserveNullAndEmptyArrays: false } },
    { $lookup: { from: to, localField: field, foreignField: toField, as: 'target' } },
    { $match: { target: { $size: 0 } } },
    { $group: { _id: '$_id' } }
  ]).toArray().map(d => d._id);
}

// Values of "field" that appear more than once among the documents that match "filter"
function duplicates(collection, field, filter = {}) {
  return db.getCollection(collection).aggregate([
    { $match: filter },
    { $group: { _id: '$' + field, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } }
  ]).toArray().map(d => d._id);
}

const count = (collection, filter = {}) => db.getCollection(collection).countDocuments(filter);

// Number of documents of every collection
const counts = {};
db.getCollectionNames().sort().forEach(c => { counts[c] = count(c); });

// 1. The copy is not empty: the data the application cannot work without is there
const required = ['users', 'productcategories', 'products', 'kitchenconfigurations'];
check('required collections are not empty', required.length, required.filter(c => !counts[c]));

// 2. Accounts and catalogue
check('every customer belongs to an existing user', count('customers'), orphans('customers', 'userId', 'users'));
check('every user has at least one role', count('users'),
  db.users.find({ $or: [{ roles: { $exists: false } }, { roles: { $size: 0 } }] }, { _id: 1 }).toArray().map(d => d._id));
check('user emails are unique', count('users'), duplicates('users', 'email'));
check('every product belongs to an existing category', count('products'), orphans('products', 'categoryCode', 'productcategories'));
check('every product allergen exists', count('products', { 'allergenCodes.0': { $exists: true } }),
  orphans('products', 'allergenCodes', 'allergens'));
check('every recipe ingredient is an existing product', count('products', { 'recipe.items.0': { $exists: true } }),
  db.products.aggregate([
    { $unwind: '$recipe.items' },
    { $lookup: { from: 'products', localField: 'recipe.items.productId', foreignField: '_id', as: 'target' } },
    { $match: { target: { $size: 0 } } },
    { $group: { _id: '$_id' } }
  ]).toArray().map(d => d._id));
check('every product image belongs to an existing product', count('productimages'),
  orphans('productimages', 'productId', 'products'));

// 3. Kitchen: exactly one active configuration
const active = db.kitchenconfigurations.find({ isActive: true }, { _id: 1 }).toArray().map(d => d._id);
check('exactly one active kitchen configuration', count('kitchenconfigurations'), active.length === 1 ? [] : active.concat(['active=' + active.length]));

// 4. Orders
check('order numbers are unique', count('orders'), duplicates('orders', 'orderNumber'));
check('every order has at least one pizza and a positive total', count('orders'),
  db.orders.find({ $or: [{ pizzaCount: { $lt: 1 } }, { totalPrice: { $lte: 0 } }] }, { _id: 1 }).toArray().map(d => d._id));
check('every ready order has its ready time', count('orders', { status: 'READY' }),
  db.orders.find({ status: 'READY', readyAt: null }, { _id: 1 }).toArray().map(d => d._id));
check('every pizza work item belongs to an existing order', count('pizzaworkitems'), orphans('pizzaworkitems', 'orderId', 'orders'));
check('every order has one work item per pizza', count('orders'),
  db.orders.aggregate([
    { $lookup: { from: 'pizzaworkitems', localField: '_id', foreignField: 'orderId', as: 'w' } },
    { $match: { $expr: { $ne: [{ $size: '$w' }, '$pizzaCount'] } } }
  ]).toArray().map(d => d._id));

// 5. Delivery markers
check('every marker assignment belongs to an existing order', count('deliverymarkerassignments'),
  orphans('deliverymarkerassignments', 'orderId', 'orders'));
check('at most one active assignment per marker', count('deliverymarkerassignments', { status: 'ACTIVE' }),
  duplicates('deliverymarkerassignments', 'markerCode', { status: 'ACTIVE' }));
check('no ready order keeps an active marker', count('deliverymarkerassignments', { status: 'ACTIVE' }),
  db.deliverymarkerassignments.aggregate([
    { $match: { status: 'ACTIVE' } },
    { $lookup: { from: 'orders', localField: 'orderId', foreignField: '_id', as: 'o' } },
    { $match: { 'o.status': 'READY' } }
  ]).toArray().map(d => d._id));

// 6. Preparation plans
check('every plan refers to existing work items', count('preparationplans'),
  orphans('preparationplans', 'workItemIds', 'pizzaworkitems', '_id', { simulation: false }));
check('every plan refers to its planning snapshot', count('preparationplans'),
  orphans('preparationplans', 'snapshotId', 'planninginputsnapshots'));
check('no work item is in two active plans', count('preparationplans', { status: 'ACTIVE' }),
  db.preparationplans.aggregate([
    { $match: { status: 'ACTIVE', simulation: false } },
    { $unwind: '$workItemIds' },
    { $group: { _id: '$workItemIds', n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } }
  ]).toArray().map(d => d._id));
check('every plan allocation belongs to an existing plan', count('planallocations'), orphans('planallocations', 'planId', 'preparationplans'));

// 7. Erasures: no record of the erasure register is back after the restore
const erased = (process.env.ERASED || '').split(' ').filter(Boolean).map(e => e.split('/'));
check('erased records are absent', erased.length,
  erased.filter(([c, id]) => db.getCollection(c).countDocuments({ _id: id }) > 0).map(([c, id]) => c + '/' + id));

print(JSON.stringify({ counts, checks, passed: checks.every(c => c.failures === 0) }));
