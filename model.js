export const paths = [
  { id: 'maya', name: 'Trust Maya', choice: 'Give Maya the brass key', owner: 'Maya', history: 'At the crossroads, you give Maya the brass key. She promises to open the laboratory and walks beside you to its door.' },
  { id: 'player', name: 'Keep control', choice: 'Keep the brass key', owner: 'You', history: 'At the crossroads, you keep the brass key in your pocket. Maya walks beside you to the laboratory, waiting for you to open it.' }
];
export const initialPassage = 'You reach the locked laboratory with Maya. You take the brass key from your pocket and unlock the door. Maya follows you inside.';
// Deliberately bounded rules: these recognize the sample's explicit ownership claims.
export function analyze(text, preserve) {
  const claims = [
    { re: /\byou\s+(?:take|pull|retrieve|draw)\b[^.!?]*\bkey\b[^.!?]*\bpocket\b|\byou\s+(?:use|hold|have|keep|carry)\b[^.!?]*\bkey\b/gi, owner: 'You', path: 'maya' },
    { re: /\bmaya\s+(?:takes?|pulls?|retrieves?|draws?|uses?|holds?|has|keeps?|carries)\b[^.!?]*\bkey\b/gi, owner: 'Maya', path: 'player' }
  ];
  const conflicts = claims.flatMap(claim => [...text.matchAll(claim.re)].map(match => ({ path: claim.path, quote: match[0], offset: match.index, evidence: paths.find(path => path.id === claim.path).history, message: `${claim.owner === 'You' ? 'You are' : 'Maya is'} assumed to hold the key, but this history assigns it to ${claim.owner === 'You' ? 'Maya' : 'you'}.` })));
  return { conflicts, consequenceRisk: preserve && !/\bkey\b/i.test(text) };
}
export function repair(preserve, strategy) {
  const shared = 'You and Maya reach the locked laboratory. Beyond the door, a machine hums in the dark.';
  if (strategy === 'separate') return {
    shared: '',
    variants: {
      maya: 'Maya takes the brass key from her coat. She opens the laboratory and holds the door for you. For now, access rests in her hands.',
      player: 'You take the brass key from your pocket and open the laboratory. Maya waits for your invitation before following you inside.'
    }
  };
  if (!preserve) return { shared: 'You and Maya reach the locked laboratory. You pause together outside, listening to the machine humming beyond the door.', variants: { maya: '', player: '' } };
  return { shared, variants: {
    maya: 'Maya takes out the brass key and unlocks the door. You wait for her to let you in; trusting her with the key means trusting her with access.',
    player: 'You take the brass key from your pocket and unlock the door. Maya waits as you decide when to lead her inside.'
  } };
}
export function toTwee(result) {
  const header = ':: StoryTitle\nThe Laboratory\n\n:: Start\nAt the crossroads, Maya asks for the brass key.\n[[Give Maya the key->GiveKey]]\n[[Keep the key->KeepKey]]\n\n:: GiveKey\n<<set $keyOwner = "maya">>\nYou give Maya the key. She walks with you to the laboratory.\n[[Continue->Laboratory]]\n\n:: KeepKey\n<<set $keyOwner = "player">>\nYou keep the key. Maya walks with you to the laboratory.\n[[Continue->Laboratory]]\n\n:: Laboratory\n';
  return header + result.shared + '\n' + (result.variants.maya || result.variants.player ? `<<if $keyOwner is "maya">>\n${result.variants.maya}\n<<else>>\n${result.variants.player}\n<</if>>\n` : '');
}
