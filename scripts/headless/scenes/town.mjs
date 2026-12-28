/** 건물 안과 자전거. 누가 무엇을 하든 모두의 화면이 같아야 한다. */
const BIKE = 200;
const ROOM = 1000;

export default async function town(kit) {
  const { people, until, near, sleep, title, pass } = kit;
  const size = people.length;
  const everyone = (work) => Promise.all(people.map(work));
  await until('모두 서로를 보고 서 있다', (all) => all.every(({ place, family }) => place === 0 && Object.keys(family).length === size - 1), 40);
  /** 다른 화면에서 본 자리가 그 사람의 화면과 같은지 */
  const seen = (all) => all.every((one) => all.every((other) => one === other || one.family[other.id]?.place === other.place));

  title('건물 안');
  const door = await people[0].room('cafe', 'door');
  await everyone(async (side, i) => {
    await sleep(i * 260);
    await side.go(...door.at, door.heading);
    await side.run(door.heading);
    await sleep(900);
    await side.stick(0, 0);
  });
  await until(`${size}명이 문으로 걸어서 같은 카페에 들어간다`, (all) => all.every(({ here }) => here === door.id), 12);
  await everyone(async (side, i) => {
    const seat = await side.room('cafe', i);
    await side.go(...seat.at, 0);
    await sleep(300);
    await side.use('앉기');
  });
  await until('모두 다른 자리에 앉고, 모든 화면에서 같은 자리로 보인다', (all) => all.every(({ place }) => place >= ROOM) && new Set(all.map(({ place }) => place)).size === size && seen(all), 15);
  await people[0].use('고르기');
  await people[0].press('유자차');
  const [{ id }] = await kit.states();
  await until('주문한 것을 든 모습이 모두에게 보인다', (all) => all.slice(1).every((one) => one.family[id].item === 8), 8);
  await everyone((side) => side.press('일어나기'));
  await until('모두 일어난다', (all) => all.every(({ place }) => place === 0), 12);

  title('노래방');
  const stage = await people[0].room('karaoke', 'karaoke');
  const light = await people[0].room('karaoke', 'light');
  await everyone((side, i) => side.go(...(i === 1 ? light : stage).at, stage.heading));
  await sleep(500);
  // 한 사람이 노래를 고르는 순간 다른 사람이 불을 끈다.
  await Promise.all([people[0].use('노래').then(() => people[0].press('피아노')), people[Math.min(1, size - 1)].use('불 끄기')]);
  await until('노래와 조명이 모든 화면에서 같다', (all) => all.every(({ shared }) => shared.rooms[stage.id]?.[1] > 0 && JSON.stringify(shared.rooms) === JSON.stringify(all[0].shared.rooms)), 10);

  title('자전거와 오토바이');
  const parked = (await kit.states())[0].bikes;
  const [x, z] = parked[0].at;
  await everyone((side, i) => side.go(x + 0.7 * Math.cos(i), z + 0.7 * Math.sin(i)));
  await sleep(500);
  await everyone((side) => side.use('일으켜 타기').catch(() => null));
  await until(`${size}명이 한꺼번에 잡아도 한 명만 핸들을 잡는다`, (all) => all.filter(({ place }) => place === BIKE).length === 1 && all.filter(({ place }) => place === BIKE + 1).length <= 1 && all.every(({ place }) => place === 0 || place === BIKE || place === BIKE + 1) && seen(all), 15);
  await sleep(600);
  let all = await kit.states();
  const riding = all.findIndex(({ place }) => place === BIKE);
  const back = all.findIndex(({ place }) => place === BIKE + 1);
  if (back >= 0) await people[back].press('내리기');
  if (size > 1) {
    const thief = all.findIndex((_, i) => i !== riding && i !== back);
    const who = thief < 0 ? back : thief;
    await sleep(500);
    await people[who].go(x + 0.6, z + 0.4);
    await sleep(500);
    await people[who].use('뺏어 타기');
    await until('뺏은 사람이 핸들을 잡고 타던 사람은 뒤로 간다', (now) => now[who].place === BIKE && now[riding].place === BIKE + 1 && seen(now), 8);
    await people[who].stick(0, 1);
    await sleep(2500);
    all = await kit.states();
    const mine = all[who].bikes[0];
    for (const one of all) if (!near(one.bikes[0].at, mine.at, 3)) throw new Error(`자전거가 다른 곳에 있습니다: ${one.bikes[0].at} ${mine.at}`);
    pass('달리는 자전거가 모든 화면에서 함께 움직인다');
    await people[who].stick(0, 0);
    await sleep(2500);
    await people[riding].press('내리기');
    await sleep(300);
    await people[who].press('내리기');
  } else await people[riding].press('내리기');
  await until('내린 자리에 눕고, 모두 같은 곳에서 본다', (now) => now.every(({ bikes, place }) => place === 0 && bikes[0].down !== 0 && near(bikes[0].at, now[0].bikes[0].at, 0.05)), 12);
}
