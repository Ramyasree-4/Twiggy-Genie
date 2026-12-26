import test from 'node:test';
import assert from 'node:assert/strict';
import { translateTeluguReply, teluguVoice } from '../src/utils/teluguTranslation.ts';

test('Telugu translation preserves names, prices, IDs and addresses', () => {
  const text = 'Your current search budget is ₹500. **Chaat Darbar 34** (R034) D0827, TG-123456, Boduppal, Hyderabad. Total: ₹184';
  const translated = translateTeluguReply(text);
  assert.match(translated, /మీ ప్రస్తుత/);
  for (const value of ['₹500', '**Chaat Darbar 34**', 'R034', 'D0827', 'TG-123456', 'Boduppal, Hyderabad', '₹184']) assert.ok(translated.includes(value));
});
test('selects only a Telugu speech voice and handles missing voices', () => {
  assert.equal(teluguVoice([{ lang: 'en-IN' }, { lang: 'te-IN' }]).lang, 'te-IN');
  assert.equal(teluguVoice([{ lang: 'hi-IN' }]), undefined);
});
