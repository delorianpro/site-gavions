// Compatibility entry point for the previous desktop-entry command.
// Its settled, whole-phone fixtures missed native non-cancelable streams and
// repeat keys begun outside the tour. The replacement observes physical pose
// on consecutive frames, beginning before the new half-visible entry gate.
const groups={entry:'geometry,cursor',lifecycle:'lifecycle,menu',native:'native,native-options,diagnostic'};
if(process.env.QA_ENTRY_GROUP&&!process.env.QA_TOUR_STATE_GROUP){
  const group=groups[process.env.QA_ENTRY_GROUP];
  if(!group)throw new Error('Unknown QA_ENTRY_GROUP');
  process.env.QA_TOUR_STATE_GROUP=group;
}
await import('./app-tour-desktop-state.mjs');
