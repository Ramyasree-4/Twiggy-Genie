import test from 'node:test';
import assert from 'node:assert/strict';
import { finalTranscript, speechConstructor } from '../src/utils/speechRecognition.ts';

test('uses standard or prefixed browser speech recognition', () => {
  class Recognition {}
  assert.equal(speechConstructor({ SpeechRecognition: Recognition }), Recognition);
  assert.equal(speechConstructor({ webkitSpeechRecognition: Recognition }), Recognition);
  assert.equal(speechConstructor({}), undefined);
});

test('only final speech results enter the editable transcript', () => {
  const results = [
    { isFinal: false, 0: { transcript: 'partial' } },
    { isFinal: true, 0: { transcript: '  dosa ' } },
    { isFinal: true, 0: { transcript: 'dikhao' } },
  ];
  assert.equal(finalTranscript({ resultIndex: 0, results }), 'dosa dikhao');
  assert.equal(finalTranscript({ resultIndex: 0, results: results.slice(0, 1) }), '');
});
