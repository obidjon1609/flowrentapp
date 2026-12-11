import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  AuthError,
  ValidationError,
  buildTonTransferLink,
  formatTon,
  isValidTcLink,
  isValidTonAddress,
  isValidTxReference,
  parseTonAmount,
  uzsToNanoTon,
  uzsToStars,
  validateCatalogTarget,
  validatePostStarsInput,
  validateTopupAmount,
  verifyTelegramInitData,
} from "./validators.ts";

test("TON address CRC16 and raw address validation", () => {
  assert.equal(
    isValidTonAddress("EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N"),
    true
  );
  assert.equal(
    isValidTonAddress("0:83dfd552e63729b472fc8c8c45ebcc6691702558b68ec7527e1ba403a0f31a81"),
    true
  );
  assert.equal(isValidTonAddress("EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2M"), false);
  assert.equal(isValidTonAddress("not-a-ton-address"), false);
});

test("TON amount parsing, formatting and UZS conversions", () => {
  assert.equal(parseTonAmount("1.5"), 1_500_000_000);
  assert.equal(parseTonAmount("0.000000001"), 1);
  assert.equal(parseTonAmount("0"), null);
  assert.equal(parseTonAmount("-2"), null);
  assert.equal(formatTon(1_500_000_000), "1.5");
  assert.equal(uzsToStars(25000, 250), 100);
  assert.equal(uzsToNanoTon(35000, 35000), 1_000_000_000);
  assert.ok(
    buildTonTransferLink("EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N", 1_000_000_000, "ORD-1")
      .startsWith("ton://transfer/")
  );
});

test("Post Stars, SMM and Catalog target validation", () => {
  const [link, qty] = validatePostStarsInput("https://t.me/fstars_news/42", "150", 1);
  assert.equal(link, "https://t.me/fstars_news/42");
  assert.equal(qty, 150);

  assert.throws(
    () => validatePostStarsInput("https://example.com/post/1", "10", 1),
    ValidationError
  );

  assert.equal(
    validateCatalogTarget("smm", "https://t.me/my_channel/12", 1, "tester"),
    "https://t.me/my_channel/12"
  );
  assert.equal(
    validateCatalogTarget("stars", "tester", 1, "tester"),
    "@tester"
  );
  assert.equal(
    validateCatalogTarget("gift", "self", 1, "myuser"),
    "@myuser"
  );
  assert.equal(validateTopupAmount("50 000"), 50000);
  assert.throws(() => validateTopupAmount("500"), ValidationError);
});

test("tx reference and tc:// link validation", () => {
  assert.equal(isValidTcLink("tc://?v=2&id=abc123&r=xyz"), true);
  assert.equal(isValidTcLink("https://t.me/test"), false);
  assert.equal(isValidTxReference("https://tonviewer.com/transaction/abc123"), true);
  assert.equal(isValidTxReference("short"), false);
});

test("Telegram WebApp initData HMAC-SHA256 verification", () => {
  const botToken = "123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11";
  const now = 1_750_000_000;
  const userJson = JSON.stringify({
    id: 424242,
    first_name: "Ali",
    last_name: "Valiev",
    username: "alivaliev",
    is_premium: true,
  });

  const params = new URLSearchParams({
    auth_date: String(now),
    query_id: "AAHdF6IQAAAAAN0XohDhrOrc",
    user: userJson,
  });
  const pairs = Array.from(params.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const checkStr = pairs.map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = crypto.createHmac("sha256", secret).update(checkStr).digest("hex");
  params.set("hash", hash);

  const auth = verifyTelegramInitData(params.toString(), botToken, 86400, now + 10);
  assert.equal(auth.user_id, 424242);
  assert.equal(auth.username, "alivaliev");
  assert.equal(auth.is_premium, true);

  assert.throws(
    () => verifyTelegramInitData(params.toString(), "wrong-token", 86400, now + 10),
    AuthError
  );
});
