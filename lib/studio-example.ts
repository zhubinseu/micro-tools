import { makeCanvas, multi, type Mode, type Source } from './image-studio';

// Original vector samples drawn locally, without fetching or storing a portrait.
function draw(portrait: boolean, alt: boolean): Source {
  const w = portrait ? 600 : 960,
    h = portrait ? 840 : 640;
  const image = makeCanvas(w, h),
    ctx = image.getContext('2d')!;
  const shape = (color: string, path: string) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  };
  const oval = (color: string, x: number, y: number, rx: number, ry: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  if (portrait) {
    ctx.fillStyle = '#9fc7f8';
    ctx.fillRect(0, 0, w, h);
    shape('#26223b', 'M92 601 Q114 510 98 307 C80 0 515 0 503 300 Q485 514 512 595 Q299 680 92 601');
    shape('#e49977', 'M227 429 H373 L381 587 L300 665 L219 587Z');
    for (const x of [136, 464]) oval('#efad8b', x, 343, 29, 48);
    shape(
      '#ffcca8',
      'M137 291 Q228 268 269 178 Q327 266 463 286 C465 441 371 527 300 527 C229 527 135 441 137 291',
    );
    for (const x of [222, 378]) {
      oval('#332739', x, 335, 11, 16);
      oval('#fff', x + 3, 330, 3, 4);
      oval('#f6ad92', x, 385, 22, 10);
      shape('#493248', 'M' + (x - 32) + ' 300 q30 -24 65 -4 l-3 9 q-34 -13 -62 4');
    }
    shape('#dd856d', 'M300 342 l-14 44 q16 10 27 0 l-16 -3Z');
    shape('#b95357', 'M257 425 Q300 441 343 425 Q300 477 257 425');
    shape('#25375b', 'M0 840 L0 742 Q8 635 216 564 L300 648 L384 564 Q592 635 600 742 L600 840Z');
    shape('#fff', 'M192 579 L223 550 L300 640 L377 550 L408 579 L300 840Z');
    shape('#c8d7eb', 'M221 648 L300 640 L237 680Z M379 648 L300 640 L363 680Z');
    shape(
      '#3e5483',
      'M183 574 L121 683 L181 682 L160 718 L300 840Z M417 574 L479 683 L419 682 L440 718 L300 840Z',
    );
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, alt ? '#8870b2' : '#72b4db');
    sky.addColorStop(0.7, alt ? '#ffc18d' : '#ffedae');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    if (alt) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    oval('#fff5d2', 672, 215, 88, 88);
    shape(
      alt ? '#b06483' : '#668da2',
      'M0 427 L164 230 L283 345 L460 165 L682 389 L825 290 L960 364 V640 H0Z',
    );
    shape('#fff5df', 'M381 245 L460 165 L538 243 L480 217 L451 242 L438 216Z');
    shape(alt ? '#71477e' : '#297688', 'M0 311 Q214 499 513 433 Q766 367 960 393 V640 H0Z');
    shape(alt ? '#f59788' : '#6abdb6', 'M0 451 H960 V640 H0Z');
    shape(
      '#fdf4d5',
      'M686 460 L508 460 L627 490 L457 526 L626 501 L518 640 H735 L606 542 L674 494 L593 465Z',
    );
    shape(alt ? '#342d57' : '#17465c', 'M0 393 Q428 460 444 640 H0Z M960 480 Q672 538 648 640 H960Z');
  }
  return { name: portrait ? '人像示例' : alt ? '暮色' : '山间', image, w, h };
}

export const examples = (mode: Mode) =>
  multi(mode) ? [draw(false, false), draw(false, true)] : [draw(mode === 'id-photo', false)];
