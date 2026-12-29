/** 승강기로 전망대에 올라갔다 내려오기와, 함께 탄 버스의 기어. 누가 무엇을 하든 모두의 화면이 같아야 한다. */
export default async function tower(kit) {
  const { people, until, near, sleep, title, pass } = kit;
  const size = people.length;
  const everyone = (work) => Promise.all(people.map(work));
  await until('모두 서로를 보고 서 있다', (all) => all.every(({ place, family }) => place === 0 && Object.keys(family).length === size - 1), 40);
  /** 모든 화면에서 모든 사람이 같은 층의 같은 높이에 있는지 */
  const level = (all) => all.every((one) => all.every((other) => one === other || (one.family[other.id]?.floor === other.floor && Math.abs(one.family[other.id].y - other.y) < 0.5)));

  title('승강기와 전망대');
  const door = await people[0].room('atrium', 'door');
  const { cabin, heading, stops } = await people[0].lift('atrium');
  const [lobby, sky] = stops;
  await everyone(async (side, i) => {
    await sleep(i * 260);
    await side.go(...door.at, door.heading);
    await side.run(door.heading);
    await sleep(900);
    await side.stick(0, 0);
  });
  await until(`${size}명이 문으로 걸어서 탑의 로비에 들어간다`, (all) => all.every(({ here }) => here === lobby.id), 12);
  const { front } = await people[0].lift('atrium');
  await everyone(async (side, i) => {
    await side.go(...front, heading + Math.PI);
    await sleep(200 + i * 350);
    await side.use('승강기 타기');
  });
  await until('모두 한 칸에 탄다', (all) => all.every(({ floor }) => floor === cabin) && level(all), 12);
  await people[size - 1].use('층');
  await until('문이 닫히고 모두 함께 올라간다', (all) => all.every(({ y, lifts }) => y > lobby.y + 8 && lifts[cabin]?.open === 0), 12);
  await until('모든 화면에서 같은 층에 서고 문이 열린다', (all) => all.every(({ y, lifts }) => lifts[cabin]?.at === 1 && lifts[cabin].open === 1 && Math.abs(y - sky.y) < 0.2) && level(all), 22);
  await everyone(async (side, i) => {
    await sleep(i * 300);
    await kit.press(side, '승강기에서 내리기');
  });
  await until('모두 전망대로 걸어 나온다', (all) => all.every(({ here, floor }) => here === sky.id && floor === sky.id) && level(all), 12);
  // 창 쪽으로 계속 걸어도 떨어지지 않는다.
  await everyone((side, i) => side.run(heading + (i / size) * Math.PI * 2));
  await sleep(4000);
  await everyone((side) => side.stick(0, 0));
  await until('창 쪽으로 계속 걸어도 모두 전망대에 있다', (all) => all.every(({ floor, y }) => floor === sky.id || floor === cabin ? Math.abs(y - sky.y) < 0.3 : false), 4);
  if (size > 1) {
    const [first] = people;
    await first.go(...front, heading + Math.PI);
    await sleep(300);
    await first.use('승강기 타기');
    await until('한 사람만 다시 탄다', (all) => all[0].floor === cabin, 8);
    await first.use('층');
    await until('한 사람은 내려가고 나머지는 전망대에 남는다', (all) => Math.abs(all[0].y - lobby.y) < 0.2 && all.slice(1).filter(({ floor }) => floor === sky.id).length >= size - 2 && level(all), 25);
  }

  title('버스의 기어');
  await everyone((side) => side.call('rides.hop', 0));
  await until('모두 버스에 앉는다', (all) => all.every(({ place }) => place > 10 && place < 20), 12);
  await sleep(500);
  await people[0].call('rides.takeWheel');
  await until('한 사람이 핸들을 잡는다', (all) => all.filter(({ place }) => place === 10).length === 1, 12);
  const at = (await kit.states()).findIndex(({ place }) => place === 10);
  // 길까지는 자동으로 나간 다음에 직접 몬다.
  await kit.press(people[at], '자동');
  await until('큰길로 나와 4단까지 저절로 오른다', (all) => all[at].rides[0].gear >= 3 && all[at].rides[0].speed > 12.6, 40);
  await kit.press(people[at], '자동');
  await people[at].stick(0, 1);
  const { gear } = (await kit.states())[at].rides[0];
  await kit.press(people[at], '기어 올리기').catch(() => people[at].call('rides.dial.shift', 1));
  await until('올린 단이 모든 화면에서 같다', (all) => all.every(({ rides }) => rides[0].gear > gear && rides[0].gear === all[at].rides[0].gear), 8);
  let fastest = 0;
  for (let i = 0; i < 10; i++) {
    await sleep(600);
    const all = await kit.states();
    const mine = all[at].rides[0];
    fastest = Math.max(fastest, mine.speed);
    for (const one of all) if (!near(one.rides[0].at, mine.at, 3 + mine.speed * 0.7)) throw new Error(`버스가 다른 곳에 있습니다: ${one.rides[0].at} ${mine.at}`);
    if (!all.every(({ place }) => place >= 10 && place < 20)) throw new Error('버스에서 떨어진 사람이 있습니다');
  }
  pass(`모두 탄 채 함께 달린다 (가장 빠를 때 시속 ${Math.round(fastest * 3.6)} km)`);
  await people[at].stick(0, 0);
}
