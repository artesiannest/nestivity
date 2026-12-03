'use strict';

const { generateKeyPairSync, randomBytes } = require('node:crypto');
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve:'prime256v1' });
const { x, y } = publicKey.export({ format:'jwk' });
const { d } = privateKey.export({ format:'jwk' });
const point = Buffer.concat([Buffer.from([4]), Buffer.from(x,'base64url'), Buffer.from(y,'base64url')]);
process.stdout.write([
  'VAPID_PUBLIC_KEY=' + point.toString('base64url'),
  'VAPID_PRIVATE_KEY=' + d,
  'CRON_SECRET=' + randomBytes(32).toString('hex'),
].join('\n') + '\n');
