import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchHint } from '../src/net/hint.js';

test('без сети просим подключить Wi-Fi', () => {
  assert.match(searchHint([]), /Нет Wi-Fi/);
});

test('с сетью показываем свой IP и начало адреса хоста', () => {
  const text = searchHint(['192.168.43.17']);
  assert.match(text, /192\.168\.43\.17/);
  assert.match(text, /начинаться на 192\.168\.43\./);
});
