import qrcode from 'qrcode-generator';

/** A QR code as an SVG string. Black on white with the quiet zone scanners need. */
export function qr(text, label) {
  const code = qrcode(0, 'M'); code.addData(text); code.make();
  const n = code.getModuleCount(); let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="${label}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path d="${path}"/></svg>`;
}
