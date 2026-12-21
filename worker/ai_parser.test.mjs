import assert from 'node:assert/strict';
import { _test as T } from './worker.js';

const items = [
  { i: 0, points: 10 },
  { i: 1, points: 5 },
];
const openAiLike = {
  result: {
    choices: [{ message: { content: '```json\n{"results":[{"i":0,"correct":true,"score":1,"comment":"Верно"},{"i":1,"correct":false,"score":0,"comment":"Ошибка"}]}\n```' } }],
  },
};
const parsed = T.aiResultFrom(openAiLike, items);
assert.equal(parsed.length, 2);
assert.equal(parsed[0].correct, true);
assert.equal(parsed[0].score, 1);
assert.equal(parsed[1].correct, false);
assert.equal(parsed[0].points, 10);
console.log('AI parser test ok');
