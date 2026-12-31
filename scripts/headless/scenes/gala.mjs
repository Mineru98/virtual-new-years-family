/** 새해 카운트다운 행사: 방이 달라도 광장에서 만나고, 사양한 사람은 제자리에 그대로 있다. 사람이 네 명 필요하다. */
export default async function gala(kit) {
  const { people, title, pass, press } = kit;
  const check = async (label, test, seconds = 9) => {
    const limit = performance.now() + seconds * 1000;
    for (;;) {
      const states = await Promise.all(all.map((side) => side.gala()));
      if (test(states)) return pass(label);
      if (performance.now() > limit) {
        states.forEach((state, i) => console.error(i, JSON.stringify(state)));
        throw new Error(label);
      }
      await kit.sleep(80);
    }
  };
  title('새해 카운트다운 행사');
  const [mom, son, daughter] = people;
  // 옆집은 다른 방에 있다.
  const neighbor = await kit.open({ hash: '' });
  await neighbor.enter('옆집');
  const all = [mom, son, daughter, neighbor];
  const move = (seconds) => Promise.all(all.map((side) => side.newYearIn(seconds)));
  await move(4000);
  await kit.sleep(300);
  await check('행사 전에는 아무 일도 없다', (states) => states.every(({ lit, invited, sky, drones, pill }) => !lit && !invited && !sky && !drones && pill === ''));
  await son.go(...(await son.spot('campfire')), 0);
  await move(299);
  await check('5분 전에 모두에게 초대장이 온다', (states) => states.every(({ invited, lit }) => invited && !lit));
  await press(mom, '다 함께 광장으로');
  await press(daughter, '다 함께 광장으로');
  await press(neighbor, '다 함께 광장으로');
  const before = (await son.gala()).away;
  await press(son, '우리끼리 있을래요');
  await check('받아들인 사람만 광장으로 간다', ([a, b, c, d]) => [a, c, d].every(({ choice, away, sky }) => choice === 'join' && away < 6 && sky) && b.choice === 'stay' && Math.abs(b.away - before) < 0.5);
  await check('다른 방의 사람을 광장에서 만나고, 같은 방의 사람은 두 번 세지 않는다', ([a, b, c, d]) => a.others === 1 && a.fans === 1 && c.others === 1 && d.others === 2 && d.fans === 2 && b.others === null);
  await check('몇 명이 함께 있는지 보여 준다', ([a, , , d]) => a.pill.includes('함께 4명') && d.pill.includes('함께 3명'));
  await press(daughter, '우리끼리 보기');
  await check('광장에서 나오면 다른 방의 사람이 보이지 않는다', ([a, , c, d]) => a.others === 1 && c.others === null && c.choice === 'stay' && d.others === 1);
  await press(daughter, '광장으로 가기');
  await check('마음을 바꾸어 다시 갈 수 있다', ([, , c, d]) => c.others === 1 && d.others === 2);
  await move(2);
  await check('0시에 종이 울린다', (states) => states.every(({ pill }) => pill.includes('새해 종')));
  await check('모두 0시를 함께 맞는다', (states) => states.every(({ bell, sky }) => bell && sky));
  await move(-23.5);
  await check('광장에 있는 사람만 사진 앞에 모인다', (states) => states.map(({ photo }) => photo).join() === 'line,before,line,line');
  await move(-30.6);
  await check('단체 사진이 저절로 찍힌다', (states) => states.map(({ card }) => card).join() === 'true,false,true,true');
  await check('찍고 나면 다시 자유롭다', ([a, , c]) => a.photo === 'after' && c.photo === 'after');
  await press(mom, '단체 사진 저장');
  if (!(await mom.state()).text.includes('사진 저장하기')) throw new Error('찍은 사진을 크게 볼 수 없습니다');
  pass('찍은 사진을 크게 보고 저장할 수 있다');
  await press(mom, '닫기');
  await move(-207.5);
  await check('행사가 끝나면 평소로 돌아온다', (states) => states.every(({ over, lit, bell, sky, drones, others, pill }) => over && !lit && !bell && !sky && !drones && others === null && pill === ''));
  const clocks = (await Promise.all([mom, son, daughter].map((side) => side.state()))).map(({ clock }) => clock);
  if (Math.max(...clocks) - Math.min(...clocks) > 0.02) throw new Error(`방의 하늘이 서로 다릅니다: ${clocks}`);
  pass('같은 방의 하늘이 서로 같다');
  neighbor.kill();
}
