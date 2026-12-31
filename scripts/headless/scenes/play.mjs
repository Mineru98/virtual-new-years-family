/**
 * 함께하는 놀거리. 사람이 몇 명이든 모두의 화면이 같아야 하고, 끝나면 모두 서 있다.
 * PLAY=bell,yut처럼 이름을 정하면 그 놀이만 시험한다.
 */
const FIRE = 40;
const MAT = 70;

export default async function play(kit) {
  const { people, until, press, answer, near, sleep, gather, title, pass } = kit;
  const size = people.length;
  const everyone = (work) => Promise.all(people.map(work));
  /** 모두 그 자리에 서 있는지. 놀이가 끝날 때마다 확인한다. */
  const standing = (all) => all.every(({ place, mode }) => place === 0 && mode === 'play');
  const total = (counts) => Object.values(counts).reduce((sum, count) => sum + count, 0);
  await until('놀기 전에 모두 서로를 보고 서 있다', (all) => standing(all) && all.every(({ family }) => Object.keys(family).length === size - 1), 40);
  const ids = (await kit.states()).map(({ id }) => id);

  const [sx, sz] = await people[0].spot('spawn');

  const games = {
    async hands() {
      if (size < 2) return;
      title('손잡기');
      await everyone((side, i) => side.go(sx, sz + i * 1.1, Math.PI / 2));
      await sleep(700);
      // 모두 첫 사람의 손을 잡으려고 한다. 손이 모자라면 줄의 끝에 이어진다.
      for (let i = 1; i < size; i++) {
        await people[i].toward(ids[0], '손잡기').catch(() => people[i].toward(ids[i - 1], '손잡기'));
        await sleep(250);
      }
      const chained = async () => (await Promise.all(people.map((side) => side.peek('hands.size')))).every((count) => count === size);
      for (let i = 0; !(await chained()); i++) {
        if (i > 60) throw new Error(`한 줄이 되지 않습니다: ${await Promise.all(people.map((side) => side.peek('hands.size')))}`);
        await sleep(100);
      }
      pass(`${size}명이 한 줄로 손을 잡는다`);
      await people[0].run(Math.PI);
      await sleep(3200);
      const walking = await kit.states();
      await people[0].stick(0, 0);
      const [from] = walking;
      for (const one of walking.slice(1)) {
        const front = walking.find(({ me }) => me.tint + 1 === one.lead);
        if (!front) throw new Error('앞사람이 없습니다');
        // 화면마다 시각이 조금씩 다르므로 자기 화면에 보이는 앞사람과 견준다.
        if (!near(one.at, one.family[front.id].at, 1.7)) throw new Error(`손을 놓칠 만큼 멀어졌습니다: ${one.at} ${one.family[front.id].at}`);
      }
      if (near(from.at, [sx, sz], 3)) throw new Error('걷지 못했습니다');
      pass('앞장선 사람을 따라 모두 함께 걷는다');
      await until('줄의 모습이 모든 화면에서 같다', (all) => all.every((one) => all.every((other) => one === other || one.family[other.id].lead === other.lead)));
      await everyone((side) => side.call('hands.letGo'));
      await until('손을 놓는다', (all) => all.every(({ lead }) => lead === 0));
    },

    async bows() {
      if (size < 2) return;
      title('세배와 덕담 봉투');
      await everyone((side, i) => side.go(sx, sz + i * 1.6, i === 0 ? 0 : Math.PI / 2));
      await sleep(600);
      await people[1].toward(ids[0], '세배하기');
      await until('절을 받은 사람에게만 답할 방법을 묻는다', (all) => all.every(({ text }, i) => (i === 0) === text.includes('세배를 받았어요')), 15);
      await answer(people[0], '덕담과 봉투 주기');
      await press(people[0], '밥 잘 먹고');
      await people[0].press('봉투 주기');
      await until('봉투가 받은 사람에게만 도착한다', (all) => all[0].text.includes('봉투를 주었어요') && all.every((one, i) => (i === 1) === one.text.includes('밥 잘 먹고')), 10);
      await press(people[1], '봉투');
      await press(people[1], '고맙습니다');
      await until('봉투를 닫고 다시 논다', standing, 12);
    },

    async dance() {
      if (size < 2) return;
      title('함께 춤추기');
      await everyone((side, i) => side.go(sx + Math.sin(i) * 1.8, sz + Math.cos(i) * 1.8, 0));
      await sleep(400);
      await people[0].call('gestures.play', 'dance');
      await Promise.all(people.slice(1).map((side) => press(side, '함께 춤추기')));
      await until('모두 함께 춤춘다', (all) => all.every(({ clip }) => clip === 'dance'));
      await everyone((side) => press(side, '그만 추기'));
      await until('춤을 그친다', (all) => all.every(({ clip }) => clip === null));
    },

    async fire() {
      title('모닥불');
      await gather('campfire', { dx: 2.2, gap: 0.5 });
      await everyone((side) => press(side, '모닥불에 둘러앉기'));
      await until('모두 다른 자리에 앉는다', (all) => new Set(all.map(({ place }) => place)).size === size && all.every(({ place }) => place >= FIRE && place < FIRE + 8), 10);
      await sleep(700);
      await until('겹쳐 앉지 않는다', (all) => all.every((one, i) => all.every((other, j) => i === j || !near(one.at, other.at, 0.4))));
      await everyone((side) => press(side, '가래떡 굽기'));
      await until('가래떡을 든 모습이 보인다', (all) => all.every(({ family }) => Object.values(family).every(({ item }) => item === 1)));
      await sleep(5600);
      await everyone((side) => press(side, '가래떡 꺼내기'));
      if (size > 1) {
        await everyone((side) => press(side, '님에게 주기'));
        await until('옆 사람과 나누어 먹는다', (all) => all.some(({ text }) => text.includes('구운 가래떡을 건넸어요')));
      }
      await everyone((side) => press(side, '일어나기'));
      await until('불가에서 일어난다', standing);
    },

    async bowls() {
      title('떡국');
      const states = await kit.states();
      const bowls = total(states[0].shared.bowls);
      await gather('foodtruck', { gap: 0.6 });
      await everyone((side) => press(side, '떡국 한 그릇 먹기'));
      await until('서로 다른 자리에서 먹는다', (all) => all.every((one, i) => Object.values(one.family).filter(({ item }) => item === 5).length === size - 1 && all.every((other, j) => i === j || !near(one.at, other.at, 0.4))), 12);
      await until('먹은 그릇의 수가 모든 화면에서 같다', (all) => all.every(({ shared }) => total(shared.bowls) === bowls + size), 25);
      await until('그릇을 돌려준다', standing, 10);
    },

    async bell() {
      title('새해 종');
      const { strokes } = (await kit.states())[0].shared;
      await gather('bell', { gap: 0.5 });
      await everyone((side) => press(side, '치기'));
      await until('종을 치는 사람들이 겹쳐 서지 않는다', (all) => all.every((one, i) => all.every((other, j) => i === j || !near(one.at, other.at, 0.4))), 4);
      const states = await until('함께 친 종을 모두 센다', (all) => all.every(({ shared }) => total(shared.strokes) === total(strokes) + size), 12);
      if (size > 2) {
        await until('여러 명의 종소리가 하나로 울린다', (all) => all.every(({ text }) => /\d명의 종소리가 하나로/.test(text)), 6);
      }
      const launched = states.map(({ launches }) => launches.fireworks.length);
      for (let count = total(states[0].shared.strokes); count < 33; ) {
        // 당목을 놓고 나면 버튼이 잠깐 사라졌다가 다시 나온다.
        await sleep(500);
        await Promise.all(people.slice(0, Math.min(size, 33 - count)).map((side) => press(side, '치기', 10)));
        count += Math.min(size, 33 - count);
        for (let tries = 0; !(await kit.states()).every(({ shared }) => total(shared.strokes) === count); tries++) {
          if (tries > 80) throw new Error(`${count}번째 종이 울리지 않습니다`);
          await sleep(100);
        }
      }
      await until('서른세 번을 채우면 모든 화면에서 금빛 불꽃이 이어진다', (all) => all.every(({ text, launches }, i) => text.includes('33번의 종소리가 모두 울렸어요') && launches.fireworks.length >= launched[i] + 11), 10);
      await sleep(1200);
    },

    async yut() {
      title('윷놀이');
      await gather('yut', { dx: 2.4, gap: 0.6 });
      // 한 사람씩 앉아야 두 편으로 고르게 나뉜다.
      for (const side of people) {
        await press(side, '윷놀이 하기');
        await sleep(350);
      }
      const states = await until('돗자리에 모두 앉는다', (all) => new Set(all.map(({ place }) => place)).size === size && all.every(({ place }) => place >= MAT && place < MAT + 8), 10);
      const teams = states.map(({ place }) => (place - MAT < 4 ? 0 : 1));
      if (size > 1 && Math.abs(teams.filter((team) => team === 0).length * 2 - size) > 1) throw new Error(`두 편의 사람 수가 다릅니다: ${teams}`);
      pass('두 편으로 고르게 나뉜다');
      const began = performance.now();
      for (let turn = 0; ; turn++) {
        const [{ shared }] = await kit.states();
        const yut = shared.yut;
        if (yut?.winner >= 0) break;
        if (turn > 400) throw new Error(`윷놀이가 끝나지 않습니다: ${JSON.stringify(yut)}`);
        const step = yut?.step ?? 0;
        const player = people[Math.max(0, teams.indexOf(yut?.turn ?? 0))];
        // 던질 차례이면 던지고, 옮길 차례이면 추천하는 말을 고른다. 윷이 구르는 동안에는 눌러도 아무 일이 없다.
        const label = (yut?.left ?? 1) > 0 ? '윷 던지기' : '번 말이 갈 곳';
        for (let tries = 0; ; tries++) {
          await player.press(label).catch(() => {});
          await sleep(150);
          const all = await kit.states();
          if (all.every((one) => one.shared.yut?.step === step + 1)) {
            if (new Set(all.map((one) => JSON.stringify(one.shared.yut))).size > 1) throw new Error('윷놀이의 상태가 다릅니다');
            break;
          }
          if (tries > 80) throw new Error(`${step + 1}번째 수를 두지 못했습니다: ${JSON.stringify(yut)} ${all[people.indexOf(player)].text}`);
        }
      }
      await until('이긴 편을 모두에게 알린다', (all) => all.every(({ text }) => text.includes('편이 이겼어요')), 12);
      console.log(`  측정  윷놀이 한 판: ${((performance.now() - began) / 1000).toFixed(0)}초`);
      await press(people.at(-1), '한 판 더');
      await until('새 판이 시작된다', (all) => all.every(({ shared }) => shared.yut.winner === -1 && shared.yut.pieces.flat().every((at) => at === 0)));
      await everyone((side) => press(side, '일어나기'));
      await until('돗자리에서 일어난다', standing);
    },

    async lights() {
      title('불꽃막대와 불꽃놀이');
      await gather('sparklers', { gap: 0.5 });
      await everyone((side) => press(side, '불꽃막대에 불 붙이기'));
      await until('모두의 불꽃막대가 보인다', (all) => all.every(({ family }) => Object.values(family).every(({ item }) => item === 2)));
      await everyone((side) => press(side, '빛 그리기'));
      await kit.measure('모두 빛을 그리는 중', 2);
      await everyone((side) => press(side, '불꽃막대 끄기'));
      await gather('fireworks', { gap: 0.5 });
      const before = (await kit.states()).map(({ launches }) => launches.fireworks.length);
      await everyone((side) => press(side, '불꽃 쏘아 올리기'));
      await until('모두가 쏜 불꽃이 모든 화면에서 같은 모양으로 올라간다', (all) => {
        const seen = all.map(({ launches }, i) => launches.fireworks.slice(before[i]).sort().join());
        return seen.every((list) => list === seen[0] && list.split(',').length === size);
      }, 20);
    },

    async lanterns() {
      title('소원 등불');
      await gather('lanterns', { gap: 0.5 });
      const senders = people.slice(0, 3);
      const wishes = ['모두 건강하기', '웃는 한 해', '여행 가기'].slice(0, senders.length);
      await Promise.all(senders.map((side) => press(side, '소원 등불 띄우기')));
      await Promise.all(senders.map((side, i) => side.type('.wish input, input[type="text"]', wishes[i])));
      await Promise.all(senders.map((side) => side.press('띄우기')));
      await until('소원이 적힌 등불이 모두에게 보인다', (all) => all.every(({ launches }) => wishes.every((wish) => launches.lanterns.includes(wish))), 10);
      await until('등불을 띄운 뒤에 다시 논다', standing, 12);
    },

    async wishes() {
      title('소원나무');
      await gather('wishes', { gap: 0.9 });
      const wishes = ['모두 건강하기', '웃는 한 해', '여행 가기', '강아지 키우기'].slice(0, size);
      const writers = people.slice(0, wishes.length);
      await Promise.all(writers.map((side) => press(side, '소원 적어 걸기', 12)));
      await Promise.all(writers.map((side, i) => side.type('.wish-paper', wishes[i])));
      await Promise.all(writers.map((side) => side.press('소원나무에 걸기')));
      const same = (all) => all.every(({ shared }) => JSON.stringify(shared.wishes) === JSON.stringify(all[0].shared.wishes));
      await until('동시에 건 소원이 모두에게 똑같이 걸린다', (all) => same(all) && wishes.every((wish) => all[0].shared.wishes.some(({ text }) => text === wish)), 10);
      await until('소원을 건 뒤에 다시 논다', standing, 12);
      await press(people[0], '걸린 소원 읽기');
      await people[0].press('떼기');
      await until('떼어 낸 소원이 모두에게서 사라진다', (all) => same(all) && all[0].shared.wishes.filter(({ text }) => text).length === wishes.length - 1, 10);
      await people[0].press('닫기');
    },

    async cairn() {
      title('돌탑');
      await gather('cairn', { gap: 0.4 });
      const pile = (all) => all.every(({ shared }) => JSON.stringify(shared.cairn) === JSON.stringify(all[0].shared.cairn));
      for (let i = 0; i < 12; i++) {
        const [{ shared }] = await kit.states();
        if (shared.cairn.stones.length >= 12) break;
        await press(people[i % size], '돌', 12);
        await sleep(700);
      }
      await until('열두 개를 함께 쌓고, 모든 화면에서 같다', (all) => pile(all) && all[0].shared.cairn.stones.length === 12, 10);
    },

    async seats() {
      title('그네와 벤치와 연과 갈매기');
      await gather('swing', { gap: 0.6, people: people.slice(0, 2) });
      await Promise.all(people.slice(0, 2).map((side) => press(side, '그네 타기')));
      await until('두 명이 나란히 앉는다', (all) => new Set(all.slice(0, 2).map(({ place }) => place)).size === Math.min(2, size) && all.slice(0, 2).every(({ place }) => place === 30 || place === 31), 10);
      await people[0].press('발 구르기');
      await Promise.all(people.slice(0, 2).map((side) => press(side, '그네에서 내리기')));
      await gather('kite', { gap: 0.5 });
      await everyone((side) => press(side, '연 날리기'));
      await until('모두의 연이 보인다', (all) => all.every(({ family }) => Object.values(family).every(({ item }) => item === 3)));
      await kit.measure('모두 연을 날리는 중', 2);
      await everyone((side) => press(side, '연 거두기'));
      await gather('pier', { gap: 0.6 });
      await everyone((side) => press(side, '갈매기에게 과자 주기'));
      await until('과자를 든 모습이 보인다', (all) => all.every(({ family }) => Object.values(family).every(({ item }) => item === 4)));
      await kit.measure('모두 갈매기에게 과자를 주는 중', 2);
      await everyone((side) => press(side, '그만 주기'));
      await until('모두 서 있다', standing);
    },

    async notes() {
      title('복주머니와 편지');
      const [px, pz] = await people[0].pouch(3);
      await people[0].go(px + 0.8, pz, -Math.PI / 2);
      await sleep(1000);
      await press(people[0], '복주머니 열기');
      await until('한 사람이 찾으면 모두의 것이 되고, 찾은 사람의 이름이 나온다', (all) => all.every(({ shared, text }, i) => ((shared.pouches >> 3) & 1) === 1 && (i === 0 || text.includes(`${all[0].me.name} 님이`))));
      await people[0].press('닫기');
      await people.at(-1).call('letters.write');
      await people.at(-1).type('textarea', '우리 가족 모두 고마워요.');
      await people.at(-1).press('우체통에 넣기');
      await until('편지가 모두에게 도착한다', (all) => all.every(({ letters }) => letters.at(-1) === '우리 가족 모두 고마워요.'));
    },

    async photo() {
      title('가족사진');
      await sleep(600);
      await until('찍기 전에 모두 서 있다', standing);
      await people[0].call('family.call');
      await until('모두 카메라 앞에 모인다', (all) => all.every((one, i) => all.every((other, j) => i === j || !near(one.at, other.at, 0.5))) && all.every((one) => near(one.at, all[0].at, 5)) && all.every(({ text }) => text.includes('손 흔들기')), 10);
      await press(people.at(-1), '만세');
      await until('모두의 화면에서 사진이 나온다', (all) => all.every(({ buttons }) => buttons.some((label) => label.includes('저장') || label.includes('공유'))), 14);
      const shots = await kit.states();
      for (const [i, one] of shots.entries()) for (const other of shots.slice(i + 1)) if (!near(one.family[other.id].at, other.at, 0.15)) throw new Error('사진 속의 자리가 다릅니다');
      pass('같은 자리에 선 모습으로 찍힌다');
      await everyone((side) => side.press('닫기'));
      await until('사진을 닫고 다시 논다', standing);
    },
  };
  const wanted = process.env.PLAY?.split(',');
  for (const [name, game] of Object.entries(games)) if (!wanted || wanted.includes(name)) await game();
}
