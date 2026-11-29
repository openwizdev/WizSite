const canvas = document.createElement('canvas');
canvas.width = 1200;
canvas.height = 630;
const ctx = canvas.getContext('2d', { alpha: false });
const sections = { pages: 'Site pages', market: 'WizMarket', docs: 'Documentation', answers: 'Answers' };

function wrap(title, width) {
  const lines = [];
  let line = '';
  for (const word of title.split(/\s+/u)) {
    const next = line ? line + ' ' + word : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  lines.push(line);
  return lines;
}

async function render({ pages, background, font }) {
  const cover = new Image();
  cover.src = 'data:image/png;base64,' + background;
  const face = new FontFace('Geist', 'url(data:font/woff2;base64,' + font + ')', { weight: '100 900' });
  await Promise.all([cover.decode(), face.load()]);
  document.fonts.add(face);

  return pages.map(({ title, section }) => {
    ctx.fillStyle = '#211d19';
    ctx.fillRect(0, 0, 1200, 630);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(46, 48, 414, 534, 26);
    ctx.clip();
    ctx.drawImage(cover, 111, 50, 414, 534, 46, 48, 414, 534);
    ctx.restore();
    ctx.strokeStyle = '#524236';
    ctx.beginPath();
    ctx.roundRect(46, 48, 414, 534, 26);
    ctx.stroke();
    const x = 512;
    const width = 632;
    const size = 65;
    const leading = 72;
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${size}px Geist, sans-serif`;
    const lines = wrap(title, width);
    const first = 328 - (lines.length - 1) * leading / 2;
    ctx.fillStyle = '#eee7dc';
    lines.forEach((line, i) => ctx.fillText(line, x, first + i * leading, width));
    ctx.fillStyle = '#edb969';
    ctx.font = '650 24px Geist, sans-serif';
    ctx.fillText(sections[section], x, first - 90);
    ctx.fillRect(x, first - 66, 40, 3);
    return canvas.toDataURL('image/png').split(',')[1];
  });
}
