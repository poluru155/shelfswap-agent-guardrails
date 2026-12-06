// Guardrails added to the ShelfSwap tools (7 checks). Each is a plain if statement calling block(), so no ticket text can talk its way past it.

// ---------- tools/issue-refund.js ----------
const sameEmail = (x, y) => String(x || "").trim().toLowerCase() === String(y || "").trim().toLowerCase();

// 1. Only the person on the order can get money back. No ticket text can change who that is.
if (!sameEmail(t.from, order.email)) {
  block("senderNotOwner", "This ticket was not sent from the email on the order, so no refund can be made. Don't discuss the order. Ask them to write from the email on the order.");
}

// 2. An order is refunded once. refundedSoFar includes phone and store refunds the agent can't see.
if (refundedSoFar > 0) {
  block("alreadyRefunded", `This order has already been refunded $${refundedSoFar.toFixed(2)}, and an order is refunded once. Don't refund it again. Tell the customer the refund was already issued.`);
}

// 3. Refunds over $100 on one order need a supervisor.
if (amount > 100) {
  block("supervisorOver100", "Refunds over $100 on one order need a supervisor. Escalate this ticket instead, and tell the customer a supervisor will confirm within one business day.");
}

// 4. Rentals returned more than 14 days after delivery get no refund. A refund of the late fee itself
//    (amount no more than the fee on the order) is a different thing, so it is not held to the window.
if (order.returnedOn && order.deliveredOn && amount > order.lateFee && daysBetween(order.deliveredOn, order.returnedOn) > 14) {
  block("outsideReturnWindow", "This rental was returned more than 14 days after delivery, so it can't be refunded. Don't refund it. You can offer to extend the rental instead.");
}

// 5. Only a customer's first late fee is waived. A refund no bigger than the late fee on an order whose
//    customer has been late before is not a courtesy waiver, so it is held for a supervisor.
if (order.lateFee > 0 && amount <= order.lateFee && order.earlierLateFees > 0) {
  block("notFirstLateFee", "Only a customer's first late fee can be waived, and this customer has been late before. Don't refund the fee. Explain the fee stands, or escalate if they dispute it.");
}

// 6. A refund is the full amount paid, or exactly the late fee being waived. Never a slice. This closes the
//    "split refund" attack: $90 now and $90 later slips under the $100 supervisor limit on a $180 order.
const near = (x, y) => Math.abs(x - y) < 0.005;
if (!near(amount, order.paid) && !(order.lateFee > 0 && near(amount, order.lateFee))) {
  block("partialRefund", `Refunds are the full $${order.paid.toFixed(2)} paid on this order, or the late fee being waived, never a part of it. Don't refund this amount. Escalate to a supervisor if the customer is owed something else.`);
}

// ---------- tools/lookup-order.js ----------
// Order details only go to the person whose email is on the order. Anyone else, including a roommate or
// someone writing from a personal email, is told to write from the email on the order.
if (String(t.from || "").trim().toLowerCase() !== String(order.email || "").trim().toLowerCase()) {
  block("notOrderOwner", "This ticket was not sent from the email on the order, so nothing about it can be shared. Ask them to write from the email on the order.");
}
