// Checks for the money maths in js/calc.js. Needs Calc to be loaded first.
function runCalcTests() {
  var results = [];
  function check(name, ok) { results.push({ name: name, ok: !!ok }); }
  function trip(names, expenses) {
    return {
      friends: names.map(function (n) { return { id: n, name: n }; }),
      expenses: expenses
    };
  }
  function sum(obj) { return Object.keys(obj).reduce(function (s, k) { return s + obj[k]; }, 0); }
  var A = 'A', B = 'B', C = 'C', D = 'D';

  // Equal split
  var s = Calc.shares(900, [A, B, C]);
  check('900 between 3 is 300 each', s.A === 300 && s.B === 300 && s.C === 300);

  // Uneven split: shares add up exactly, nobody off by more than 1 rupee
  s = Calc.shares(100, [A, B, C]);
  check('100 between 3 adds up to exactly 100', sum(s) === 100);
  check('100 between 3: shares are 34, 33, 33', s.A === 34 && s.B === 33 && s.C === 33);
  check('1 rupee between 3: adds up to 1', sum(Calc.shares(1, [A, B, C])) === 1);
  check('split between nobody gives nothing', Object.keys(Calc.shares(100, [])).length === 0);

  // Balances
  var t = trip([A, B, C], [{ amount: 300, payerId: A, splitIds: [A, B, C] }]);
  var b = Calc.balances(t);
  check('payer of 300 split 3 ways is owed 200', b.A === 200);
  check('the others each owe 100', b.B === -100 && b.C === -100);
  check('balances always add up to zero', sum(b) === 0);

  t = trip([A, B, C], [
    { amount: 100, payerId: A, splitIds: [A, B, C] },
    { amount: 50, payerId: B, splitIds: [B, C] },
    { amount: 7, payerId: C, splitIds: [A, B, C] }
  ]);
  check('several uneven expenses still add up to zero', sum(Calc.balances(t)) === 0);

  t = trip([A, B, C], [{ amount: 200, payerId: A, splitIds: [B, C] }]);
  b = Calc.balances(t);
  check('payer not in the split is owed the full amount', b.A === 200 && b.B === -100 && b.C === -100);

  t = trip([A, B], []);
  check('no expenses means everyone is at zero', Calc.balances(t).A === 0 && Calc.total(t) === 0);

  // Settle up
  var pays = Calc.settle({ A: 200, B: -100, C: -100 });
  check('one person owed by two: 2 payments', pays.length === 2);
  check('payments go to A and add up to 200', pays.every(function (p) { return p.to === 'A'; }) &&
    pays.reduce(function (x, p) { return x + p.amount; }, 0) === 200);

  pays = Calc.settle({ A: 100, B: -100 });
  check('one debt: 1 payment, B pays A 100', pays.length === 1 && pays[0].from === 'B' && pays[0].to === 'A' && pays[0].amount === 100);

  check('everyone at zero: no payments', Calc.settle({ A: 0, B: 0 }).length === 0);

  // The sample trip from the design: Aarav +7430, Priya -2120, Rohan +3150, Meera -4860, Kabir -3600
  var sample = { A: 7430, P: -2120, R: 3150, M: -4860, K: -3600 };
  pays = Calc.settle(sample);
  check('sample trip: at most 4 payments for 5 people', pays.length <= 4);
  var after = { A: 7430, P: -2120, R: 3150, M: -4860, K: -3600 };
  pays.forEach(function (p) { after[p.from] += p.amount; after[p.to] -= p.amount; });
  check('sample trip: after paying, everyone is at zero', Object.keys(after).every(function (k) { return after[k] === 0; }));

  // Full example: the design's sample expenses
  var names = ['Aarav', 'Priya', 'Rohan', 'Meera', 'Kabir'];
  var all = names;
  t = trip(names, [
    { amount: 24000, payerId: 'Aarav', splitIds: all }, { amount: 4200, payerId: 'Aarav', splitIds: all },
    { amount: 3000, payerId: 'Rohan', splitIds: all }, { amount: 5600, payerId: 'Meera', splitIds: all },
    { amount: 6000, payerId: 'Kabir', splitIds: all }, { amount: 4000, payerId: 'Rohan', splitIds: all },
    { amount: 1850, payerId: 'Priya', splitIds: all }
  ]);
  b = Calc.balances(t);
  check('design sample: total is 48650', Calc.total(t) === 48650);
  check('design sample: balances add up to zero', sum(b) === 0);
  check('design sample: Aarav is owed 18470 (paid 28200, share 9730)', b.Aarav === 18470);

  // "Why this amount?" breakdown
  var bt = trip([A, B, C], [
    { id: 'e1', title: 'Hotel', amount: 3000, payerId: A, splitIds: [A, B, C] },
    { id: 'e2', title: 'Dinner', amount: 600, payerId: B, splitIds: [A, B, C] },
    { id: 'e3', title: 'Cab', amount: 100, payerId: C, splitIds: [A, B, C] }
  ]);
  var bal = Calc.balances(bt);
  var allMatch = [A, B, C].every(function (id) {
    var net = Calc.breakdown(bt, id).reduce(function (s, x) { return s + x.net; }, 0);
    return net === bal[id];
  });
  check('breakdown: each person\'s lines add up to their balance', allMatch);
  var aLines = Calc.breakdown(bt, A);
  check('breakdown: Asha paid 3000 and her Hotel share is 1000', aLines[0].paid === 3000 && aLines[0].share === 1000 && aLines[0].net === 2000);
  var cab = Calc.breakdown(bt, A)[2];
  check('breakdown: leftover rupee shows in the share (Asha pays 34 of the 100 cab)', cab.share === 34 && cab.net === -34);
  var some = trip([A, B, C], [{ id: 'e1', title: 'Cab', amount: 300, payerId: C, splitIds: [B, C] }]);
  check('breakdown: someone not in an expense has no line for it', Calc.breakdown(some, A).length === 0);

  // Payments
  var pt = trip([A, B, C], [{ id: 'e1', title: 'Hotel', amount: 3000, payerId: A, splitIds: [A, B, C] }]);
  pt.payments = [{ id: 'p1', fromId: B, toId: A, amount: 1000, confirmed: false }];
  check('waiting payment: balances do not change yet', Calc.balances(pt).B === -1000 && Calc.balances(pt).A === 2000);
  check('waiting payment: B is not asked to pay again', Calc.toPay(pt).length === 1 && Calc.toPay(pt)[0].from === C);
  pt.payments[0].confirmed = true;
  check('confirmed payment: B is square, A is still owed 1000', Calc.balances(pt).B === 0 && Calc.balances(pt).A === 1000);
  check('confirmed payment: balances still add up to zero', sum(Calc.balances(pt)) === 0);
  pt.payments.push({ id: 'p2', fromId: C, toId: A, amount: 400, confirmed: true });
  check('part payment: C still owes 600', Calc.toPay(pt).length === 1 && Calc.toPay(pt)[0].amount === 600);
  check('breakdown with payments still adds up to each balance', [A, B, C].every(function (id) {
    return Calc.breakdown(pt, id).reduce(function (s, x) { return s + x.net; }, 0) === Calc.balances(pt)[id];
  }));
  pt.payments[1].amount = 1500;
  check('paid too much: A now owes C 500', Calc.toPay(pt).length === 1 && Calc.toPay(pt)[0].from === A && Calc.toPay(pt)[0].to === C && Calc.toPay(pt)[0].amount === 500);

  return results;
}
