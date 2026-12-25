import { createHash, createPublicKey, verify } from "node:crypto";

/** Tauri wraps minisign's text files in one more layer of base64. */
const lines = (value) => Buffer.from(value.trim(), "base64").toString("utf8").split("\n");

/** The version an installer was signed as. Throws unless `signature` was made by the owner of `pubkey`. */
export function signedVersion(pubkey, installer, signature) {
  const key = Buffer.from(lines(pubkey)[1] ?? "", "base64"); // algorithm (2), key id (8), key (32)
  const [, sigLine = "", commentLine = "", globalLine = ""] = lines(signature);
  const sig = Buffer.from(sigLine, "base64"); // algorithm (2), key id (8), signature (64)
  if (key.length !== 42 || sig.length !== 74 || sig.toString("latin1", 0, 2) !== "ED") {
    throw new Error("The update key or signature is not in the expected format");
  }
  if (!key.subarray(2, 10).equals(sig.subarray(2, 10))) {
    throw new Error("Signed with a different key than desktop/src-tauri/update-key.pub");
  }
  const publicKey = createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: key.subarray(10).toString("base64url") },
    format: "jwk",
  });
  const comment = commentLine.replace(/^trusted comment: /, "");
  const digest = createHash("blake2b512").update(installer).digest();
  const signedComment = Buffer.concat([sig.subarray(10), Buffer.from(comment)]);
  if (
    !verify(null, digest, publicKey, sig.subarray(10)) ||
    !verify(null, signedComment, publicKey, Buffer.from(globalLine, "base64"))
  ) {
    throw new Error("The signature does not match the installer");
  }
  return comment.match(/(?:^|\t)version:([^\t]+)/)?.[1] ?? null;
}
