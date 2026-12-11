export const DFDVSOL_POOL_ADDRESS = "pyZMBjpWsVjKANAYK5mpNbKiws2krjRPZ2N2UYCSnbP";
export const DFDVSOL_MINT = "sctmB7GPi5L2Q5G9tUSzXvhZ4YiDMEGcRov9KfArQpx";

const base58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function isPublicKey(address: string): boolean {
  if (address.length < 32 || address.length > 44) return false;
  let value = 0n;
  for (const character of address) {
    const digit = base58.indexOf(character);
    if (digit < 0) return false;
    value = value * 58n + BigInt(digit);
  }
  const leadingZeros = address.length - address.replace(/^1+/, "").length;
  const valueBytes = value === 0n ? 0 : Math.ceil(value.toString(16).length / 2);
  return leadingZeros + valueBytes === 32;
}

export function encodePublicKey(bytes: Buffer): string {
  let value = BigInt(`0x${bytes.toString("hex")}`);
  let encoded = "";
  while (value > 0n) {
    encoded = base58[Number(value % 58n)] + encoded;
    value /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    encoded = "1" + encoded;
  }
  return encoded;
}
