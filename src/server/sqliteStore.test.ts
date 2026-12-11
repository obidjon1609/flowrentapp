import test from "node:test";
import assert from "node:assert/strict";
import { SqliteStore } from "./sqliteStore.ts";
import {
  ce,
  productEmojiKey,
  stripCustomEmojisHtml,
  stripKeyboardCustomEmojis,
} from "./customEmojis.ts";

test("SqliteStore seeds SMM, Gift, Premium, Stars products and CMS texts", () => {
  const store = new SqliteStore(":memory:");
  try {
    const products = store.getActiveCatalog();
    assert.ok(products.some((p) => p.category === "smm"));
    assert.ok(products.some((p) => p.category === "gift"));
    assert.ok(products.some((p) => p.category === "premium"));
    assert.ok(products.some((p) => p.category === "stars"));

    const texts = store.getAllTexts();
    assert.ok(texts.some((t) => t.key === "welcome_message"));
    assert.ok(texts.some((t) => t.key === "btn_smm"));

    store.updateText("btn_smm", "📈 SMM Market");
    assert.equal(store.getButtonLabel("btn_smm"), "📈 SMM Market");
    store.resetText("btn_smm");
    assert.equal(store.getButtonLabel("btn_smm"), "📈 SMM xizmatlar");
  } finally {
    store.close();
  }
});

test("SqliteStore handles referral registration, atomic balance payment, and duplicate receipts", () => {
  const store = new SqliteStore(":memory:");
  try {
    const { user: referrer } = store.getOrCreateUser(101, "ref_user", "Referrer", 0);
    const { user: buyer } = store.getOrCreateUser(202, "buyer_user", "Buyer", 50000, referrer.user_id);
    assert.equal(buyer.referrer_id, 101);
    assert.equal(store.getUserById(101)?.referrals_count, 1);

    const uid = SqliteStore.generateOrderUid();
    store.createOrder({
      order_uid: uid,
      user_id: 202,
      order_type: "smm",
      target: "@my_channel",
      quantity: 1,
      amount_uzs: 9000,
      payment_method: "p2p_card",
      item_title: "100 Kanal obunachi",
    });

    // Atomic pay from balance
    assert.equal(store.payOrderFromBalance(uid, 202, 9000), true);
    assert.equal(store.getUserById(202)?.balance, 41000);
    assert.equal(store.getUserById(202)?.total_spent, 9000);
    assert.equal(store.getOrderByUid(uid)?.status, "processing");

    // Cannot pay twice
    assert.equal(store.payOrderFromBalance(uid, 202, 9000), false);

    // Duplicate receipt check
    const uid2 = SqliteStore.generateOrderUid();
    store.createOrder({
      order_uid: uid2,
      user_id: 202,
      order_type: "topup",
      target: "balance",
      quantity: 1,
      amount_uzs: 20000,
      payment_method: "p2p_card",
    });
    assert.equal(store.setOrderReceipt(uid2, "file_1", "uniq_hash_abc"), true);
    assert.equal(store.receiptExists("uniq_hash_abc"), true);

    const uid3 = SqliteStore.generateOrderUid();
    store.createOrder({
      order_uid: uid3,
      user_id: 202,
      order_type: "topup",
      target: "balance",
      quantity: 1,
      amount_uzs: 20000,
      payment_method: "p2p_card",
    });
    assert.equal(store.setOrderReceipt(uid3, "file_2", "uniq_hash_abc"), false);
  } finally {
    store.close();
  }
});

test("SqliteStore handles complete manual NFT rental lifecycle", () => {
  const store = new SqliteStore(":memory:");
  try {
    store.getOrCreateUser(303, "renter", "Renter", 0);
    const nfts = store.getNfts(true);
    assert.ok(nfts.length >= 1);
    const nft = nfts[0];

    const rental = store.createRental({
      rental_uid: "ORD-RENT-1",
      user_id: 303,
      nft_id: nft.id,
      duration_days: 3,
      amount_nano: nft.daily_price_nano * 3,
      wallet_address: "EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N",
    });
    assert.ok(rental);
    assert.equal(rental.status, "awaiting_payment");

    // Reserved NFT should no longer appear in active unreserved pool
    assert.equal(store.getNfts(true).some((n) => n.id === nft.id), false);

    assert.equal(
      store.submitRentalPaymentTx(rental.id, 303, "https://tonviewer.com/transaction/tx123"),
      true
    );
    assert.equal(store.approveRentalPayment(rental.id), true);
    assert.equal(
      store.submitRentalAccountLink(rental.id, 303, "tc://?v=2&id=test"),
      true
    );
    assert.equal(store.activateRental(rental.id), true);
    assert.equal(store.getRental(rental.id)?.status, "active");
    assert.equal(store.countUserActiveRentals(303), 1);
  } finally {
    store.close();
  }
});

test("SqliteStore product category filtering, deletion, and latest pending order", () => {
  const store = new SqliteStore(":memory:");
  try {
    store.getOrCreateUser(404, "buyer", "Buyer", 0);
    const created = store.createProduct({
      category: "smm",
      title: "100 Test Subs",
      price_uzs: 12000,
    });
    assert.ok(store.getProductsByCategory("smm", true).some((p) => p.id === created.id));
    assert.equal(store.deleteProduct(created.id), true);
    assert.equal(store.getProductById(created.id), null);

    store.createOrder({
      order_uid: "ORD-PEND-1",
      user_id: 404,
      order_type: "topup",
      target: "balance",
      quantity: 1,
      amount_uzs: 10000,
      payment_method: "p2p_card",
    });
    const ord2 = store.createOrder({
      order_uid: "ORD-PEND-2",
      user_id: 404,
      order_type: "post_stars",
      target: "https://t.me/test/1",
      quantity: 10,
      amount_uzs: 2500,
      payment_method: "p2p_card",
    });
    assert.equal(store.getLatestPendingOrder(404)?.order_uid, ord2.order_uid);
  } finally {
    store.close();
  }
});

test("customEmojis helpers strip <tg-emoji> and keyboard icons safely", () => {
  const html = `${ce("star")} <b>FStars</b>`;
  assert.ok(html.includes("<tg-emoji emoji-id="));
  assert.equal(stripCustomEmojisHtml(html), "⭐ <b>FStars</b>");

  const kb = {
    inline_keyboard: [[{ text: "Go", callback_data: "x", style: "primary", icon_custom_emoji_id: "123" }]],
  };
  const clean = stripKeyboardCustomEmojis(kb) as any;
  assert.equal(clean.inline_keyboard[0][0].icon_custom_emoji_id, undefined);
  assert.equal(clean.inline_keyboard[0][0].style, undefined);
  assert.equal(productEmojiKey("prem_1m", "premium"), "diamond");
});
