/** 들어오고 나가기, 걷기, 버스와 오픈카, 하늘의 시간. 끝나면 처음과 같은 수의 사람이 방에 남아 있다. */
const BUS = 10;
const CAR = 20;
const TAU = Math.PI * 2;

export default async function core(kit) {
  const { people, until, press, near, sleep, size, title, pass } = kit;
  const crowd = size > 2;

  title('들어오기');
  let states = await until(`${size}명이 모두 서로를 본다`, (all) => all.every((one) => one.status === 'connected' && one.peers.length === all.length - 1 && Object.keys(one.family).length === all.length - 1), 40);
  if (new Set(states.map(({ me }) => me.tint)).size !== size) throw new Error('색이 겹칩니다');
  if (states.filter(({ host }) => host).length !== 1) throw new Error('방장이 한 명이 아닙니다');
  pass('색이 모두 다르고 방장은 한 명이다');
  for (const [i, a] of states.entries()) for (const b of states.slice(i + 1)) if (near(a.at, b.at, 0.75)) throw new Error('겹쳐 서 있습니다');
  pass('서로 겹치지 않게 반원으로 선다');

  title('걷기');
  const [sx, sz] = await people[0].spot('spawn');
  await Promise.all(people.map((side, i) => side.go(sx + Math.sin((i / size) * TAU) * 2, sz + Math.cos((i / size) * TAU) * 2, 0)));
  await Promise.all(people.map((side, i) => side.run((i / size) * TAU)));
  await until('걷는 모습이 모두에게 보인다', (all) => all.every((one) => Object.values(one.family).filter(({ speed }) => speed > 1.5).length >= size - 1));
  await kit.measure('모두 걷는 중', 1.5);
  await Promise.all(people.map((side) => side.stick(0, 0)));
  const together = (all, gap) => all.every((one) => all.every((other) => one === other || near(one.family[other.id].at, other.at, gap)));
  await until('멈춘 자리가 모든 화면에서 같다', (all) => together(all, 0.08));

  title('가족 버스');
  const boardBus = async (side, i) => {
    const { rides } = await side.state();
    const [x, z] = rides[0].at;
    const { heading } = rides[0];
    // 앞에서 뒤로, 양옆으로 나누어 선다.
    const out = i % 2 === 0 ? 1.9 : -1.9;
    const ahead = 1.6 - Math.floor(i / 2) * 1.05;
    await side.go(x + Math.cos(heading) * out + Math.sin(heading) * ahead, z - Math.sin(heading) * out + Math.cos(heading) * ahead, heading);
  };
  await Promise.all(people.map(boardBus));
  await press(people[0], '버스 운전하기');
  await Promise.all(people.slice(1).map((side) => press(side, '버스에 타기')));
  const seated = (all) => new Set(all.map(({ place }) => place)).size === all.length && all.every(({ place }) => place >= BUS && place < BUS + 8);
  await until('모두 다른 자리에 앉는다', (all) => seated(all) && all.every((one) => all.every((other) => one === other || one.family[other.id].place === other.place)), 12);
  await press(people[0], '자동');
  const riding = (all, vehicle, gap) => all.every(({ rides, at }) => near(rides[vehicle].at, all[0].rides[vehicle].at, gap) && near(at, rides[vehicle].at, 3.2));
  await until('버스가 달리고, 모든 화면에서 같은 곳을 지난다', (all) => all.every(({ rides }) => rides[0].speed > 5) && riding(all, 0, 6.5), 20);
  await kit.measure('버스가 달리는 중', 3);
  await press(people.at(-1), '라디오');
  await until('라디오를 함께 듣는다', (all) => all.every(({ shared }) => shared.radio[0] === 1));

  title('운전하던 사람이 사라질 때');
  const memory = await people[0].storage();
  people[0].kill();
  people.shift();
  if (people.length > 0) {
    states = await until('남은 사람의 버스가 천천히 멈추고, 자리가 모두 같다', (all) => all.every(({ rides, peers }) => Math.abs(rides[0].speed) < 0.1 && peers.length === all.length - 1) && all.every(({ rides, shared }) => near(rides[0].at, all[0].rides[0].at, 0.15) && near(shared.vehicles[0], all[0].rides[0].at, 0.15)), 30);
    if (!states.every(({ place }) => place > BUS && place < BUS + 8)) throw new Error('앉아 있던 사람이 자리를 잃었습니다');
    if (states.filter(({ host }) => host).length !== 1) throw new Error('방장이 한 명이 아닙니다');
    pass('앉은 자리를 지키고, 새 방장은 한 명이다');
    await press(people[0], '운전하기');
    await until('다른 사람이 운전대를 잡는다', (all) => all[0].place === BUS && all.slice(1).every((one) => one.family[all[0].id].place === BUS));
    await people[0].stick(0, 1);
    await until('다시 달린다', (all) => all.every(({ rides }) => rides[0].speed > 2.5));
    await people[0].stick(0, 0);
  }

  title('돌아오기');
  const back = await kit.open({ storage: memory });
  await back.enter('민루');
  back.label = '민루';
  people.push(back);
  await until('같은 번호로 돌아와서 함께한 기록이 이어진다', (all) => all.at(-1).me.key === JSON.parse(JSON.stringify(memory['vnyf:key'] ?? '')) && all.every(({ peers, shared }) => peers.length === size - 1 && shared.radio[0] === 1), 25);
  const { id: driver } = await people[0].state();
  if (size > 1) {
    await sleep(600);
    await back.beside(driver);
    await until('달리는 버스에 바로 올라탄다', (all) => all.at(-1).place > BUS && all.at(-1).place < BUS + 8 && seated(all), 8);
  }
  await press(people[0], '버스에서 내리기');
  await until('버스를 세우고 내린다', (all) => all[0].place === 0 && all.every(({ rides }) => Math.abs(rides[0].speed) < 0.1), 15);
  await Promise.all(people.slice(1).map((side) => press(side, '버스에서 내리기')));
  await until('모두 내려서 겹치지 않게 선다', (all) => all.every(({ place }) => place === 0) && together(all, 0.12), 12);

  title('오픈카');
  await sleep(300);
  await people[0].press('메뉴');
  await people[0].press('차 부르기');
  await press(people[0], '오픈카');
  await until('부른 차가 모두에게 같은 곳에 있다', (all) => all.every(({ shared, rides }) => shared.vehicles[1].join() === all[0].shared.vehicles[1].join() && near(rides[1].at, all[0].rides[1].at, 0.1)));
  const two = people.slice(0, Math.min(2, size));
  for (const [i, side] of two.entries()) {
    const { rides } = await side.state();
    const [x, z] = rides[1].at;
    const out = i === 0 ? 1.5 : -1.5;
    await side.go(x + Math.cos(rides[1].heading) * out, z - Math.sin(rides[1].heading) * out, 0);
  }
  await press(two[0], '오픈카 운전하기');
  if (two[1]) await press(two[1], '오픈카에 타기');
  await until('둘이 오픈카에 탄다', (all) => all[0].place === CAR && (size < 2 || all[1].place === CAR + 1));
  if (crowd) {
    const rest = people.slice(2);
    await Promise.all(rest.map(boardBus));
    await press(rest[0], '버스 운전하기');
    await Promise.all(rest.slice(1).map((side) => press(side, '버스에 타기')));
    await until('나머지는 버스에 탄다', (all) => all.slice(2).every(({ place }) => place >= BUS && place < BUS + 8), 10);
    await Promise.all([press(two[0], '자동'), press(rest[0], '자동')]);
    await until('두 차가 함께 달린다', (all) => all.every(({ rides }) => rides[0].speed > 4 && rides[1].speed > 4) && all.every(({ rides }) => near(rides[0].at, all[0].rides[0].at, 7) && near(rides[1].at, all[0].rides[1].at, 7)), 25);
    let closest = Infinity;
    for (let i = 0; i < 40; i++) {
      const [{ rides }] = await kit.states();
      closest = Math.min(closest, Math.hypot(rides[0].at[0] - rides[1].at[0], rides[0].at[1] - rides[1].at[1]));
      await sleep(60);
    }
    if (closest < 1.9) throw new Error(`차가 서로 뚫고 지나갔습니다: ${closest.toFixed(2)} m`);
    pass(`차끼리 겹치지 않는다 (가장 가까울 때 ${closest.toFixed(1)} m)`);
    await kit.measure('두 차가 달리는 중', 3);
    await Promise.all([press(two[0], '차에서 내리기'), press(rest[0], '버스에서 내리기')]);
    await Promise.all(people.filter((side) => side !== two[0] && side !== rest[0]).map((side) => press(side, '내리기')));
  } else await Promise.all(two.map((side) => press(side, '내리기')));
  await until('모두 내린다', (all) => all.every(({ place }) => place === 0), 20);

  title('새해와 해돋이');
  await people[0].nearMidnight(9);
  await until('새해를 함께 기다린다', (all) => all.every(({ clock }) => clock > -1.1 && clock < -0.99), 12);
  states = await until('새해 0시에 모두 새해 인사를 본다', (all) => all.every(({ crossed, text }) => crossed.midnight > 0 && text.includes('새해 복 많이 받으세요')), 14);
  const spread = (key) => {
    const times = states.map(({ crossed }) => crossed[key]);
    return (Math.max(...times) - Math.min(...times)) / 1000;
  };
  if (spread('midnight') > 0.3) throw new Error(`새해가 ${spread('midnight')}초 차이로 왔습니다`);
  pass(`새해 0시가 ${spread('midnight').toFixed(2)}초 안에 함께 온다`);
  await sleep(7000);
  states = await kit.states();
  const shells = states.map(({ launches }) => launches.fireworks.slice(0, 6).join());
  if (shells[0] === '' || new Set(shells).size !== 1) throw new Error(`불꽃이 다릅니다: ${shells.join(' / ')}`);
  pass('같은 불꽃이 모든 화면에서 같은 순서로 터진다');
  await people.at(-1).sky('sunrise');
  await until('고른 하늘을 함께 본다', (all) => all.every(({ clock }) => clock > 0.9), 10);
  states = await until('해가 함께 떠오른다', (all) => all.every(({ crossed, text }) => crossed.sunrise > 0 && text.includes('첫 해가 떠올랐어요')), 45);
  if (spread('sunrise') > 0.3) throw new Error(`해가 ${spread('sunrise')}초 차이로 떠올랐습니다`);
  pass(`해가 ${spread('sunrise').toFixed(2)}초 안에 함께 떠오른다`);

  if (size === 8) {
    title('아홉 번째 사람');
    const ninth = await kit.open();
    await ninth.enter('아홉째');
    for (let i = 0; (await ninth.state()).status !== 'full'; i++) {
      if (i > 200) throw new Error('자리가 찼다는 것을 모릅니다');
      await sleep(100);
    }
    const waiting = await ninth.state();
    if (!waiting.text.includes('여덟 명이 모두 모였어요') || waiting.peers.length !== 0) throw new Error(`안내가 다릅니다: ${waiting.text}`);
    await sleep(1500);
    if ((await people[0].state()).peers.length !== 7) throw new Error('아홉 명이 되었습니다');
    pass('자리가 없다고 다정하게 알려 준다');
    const host = (await kit.states()).findIndex((one) => one.host);
    await people[host].close();
    people[host].kill();
    people.splice(host, 1);
    ninth.label = '아홉째';
    people.push(ninth);
    states = await until('방장이 나가면 기다리던 사람이 들어오고, 새 방장은 한 명이다', (all) => all.every(({ peers, status }) => status === 'connected' && peers.length === 7) && all.filter((one) => one.host).length === 1, 30);
  }
}
