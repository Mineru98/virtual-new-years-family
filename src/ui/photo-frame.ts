export interface PhotoCaption {
  /** 함께 찍은 사람들의 이름 */
  names: string[];
  date: Date;
}

const HAND = "'Nanum Pen Script', 'Gowun Dodum', sans-serif";
const TITLE = "'Gowun Batang', 'Gowun Dodum', serif";

/** 사진 둘레에 한지 여백을 두르고, 아래쪽에 새해 인사와 이름, 날짜를 적는다. */
export async function decorate(image: Blob, { names, date }: PhotoCaption): Promise<Blob> {
  const picture = await createImageBitmap(image);
  const unit = Math.min(picture.width, picture.height) / 100;
  const side = Math.round(unit * 4.5);
  const foot = Math.round(unit * 23);
  const canvas = document.createElement('canvas');
  canvas.width = picture.width + side * 2;
  canvas.height = picture.height + side + foot;
  const context = canvas.getContext('2d');
  if (!context) return image;
  await Promise.allSettled([document.fonts.load(`40px ${HAND}`, '새해 복'), document.fonts.load(`40px ${TITLE}`, '새해 복')]);

  context.fillStyle = '#f7f0e3';
  context.fillRect(0, 0, canvas.width, canvas.height);
  // 한지의 섬유
  context.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    const angle = Math.random() * Math.PI;
    const length = unit * (1 + Math.random() * 4);
    context.strokeStyle = i % 3 ? 'rgb(170 140 96 / 0.12)' : 'rgb(255 255 255 / 0.5)';
    context.lineWidth = Math.max(1, unit * 0.09);
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + Math.cos(angle) * length * 0.5 + unit, y + Math.sin(angle) * length * 0.5, x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    context.stroke();
  }
  context.drawImage(picture, side, side);
  context.strokeStyle = 'rgb(38 42 77 / 0.35)';
  context.lineWidth = Math.max(1, unit * 0.15);
  context.strokeRect(side, side, picture.width, picture.height);

  // 수평선에서 떠오르는 해
  const horizon = side + picture.height + foot * 0.5;
  const sunX = canvas.width - side - unit * 9;
  context.fillStyle = '#e9943a';
  context.beginPath();
  context.arc(sunX, horizon, unit * 5.2, Math.PI, 0);
  context.fill();
  context.strokeStyle = '#262a4d';
  context.lineWidth = Math.max(1, unit * 0.22);
  context.beginPath();
  context.moveTo(sunX - unit * 8.5, horizon);
  context.lineTo(sunX + unit * 8.5, horizon);
  context.stroke();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#262a4d';
  context.font = `${unit * 5}px ${TITLE}`;
  context.fillText('2027', sunX, horizon + unit * 4.6);

  context.textAlign = 'left';
  const left = side + unit * 1.5;
  const room = sunX - unit * 11 - left;
  let size = unit * 10.5;
  do {
    context.font = `${size}px ${HAND}`;
    size *= 0.95;
  } while (context.measureText('새해 복 많이 받으세요').width > room && size > unit * 3);
  context.fillText('새해 복 많이 받으세요', left, side + picture.height + foot * 0.4);
  const day = `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;
  context.fillStyle = '#5d5f7d';
  size = unit * 5.6;
  const line = [names.join(' 그리고 '), day].filter(Boolean).join('   ');
  do {
    context.font = `${size}px ${HAND}`;
    size *= 0.95;
  } while (context.measureText(line).width > room && size > unit * 2);
  context.fillText(line, left, side + picture.height + foot * 0.74);
  picture.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('액자를 만들지 못했습니다'))), 'image/jpeg', 0.92));
}
