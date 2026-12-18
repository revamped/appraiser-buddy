/*
 * Make the ECDSA P-256 key pair for signing passes. Run once: node tools/make-keys.js
 * Put the private JWK in the claim worker's PRIVATE_JWK secret (never in the repo), and the public JWK in
 * config.js as publicKeyJwk.
 */
const { webcrypto } = require('crypto');
(async () => {
  const k = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = await webcrypto.subtle.exportKey('jwk', k.publicKey);
  const priv = await webcrypto.subtle.exportKey('jwk', k.privateKey);
  console.log('PUBLIC (config.js publicKeyJwk):\n' + JSON.stringify({ kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }));
  console.log('\nPRIVATE (worker secret PRIVATE_JWK, keep secret):\n' + JSON.stringify(priv));
})();
