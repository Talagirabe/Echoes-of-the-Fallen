// The order below records each cell's position on the original painted sheet.
const featured={'satchel.1':'witness-orders','satchel.2':'hidden-order','satchel.3':'clerks-receipt',
  'loaf.1':'six-hats','loaf.2':'shared-loaf','pay.3':'silver-pay','wax.1':'lit-seal','seam.1':'linen-seam','stables.1':'stable-light'};
export const paintedSheets=[
  'loaf.3 blanket.1 blanket.2 blanket.3 stables.2 stables.3 pay.1 pay.2 lantern.1 lantern.2 lantern.3 cuff.1 cuff.2 cuff.3 wax.2 wax.3'.split(' '),
  'seam.2 seam.3 tongs.1 tongs.2 tongs.3 first_watch.1 first_watch.2 first_watch.3 docket.1 docket.2 docket.3 docket.4 glove.1 glove.2 glove.3 glove.4'.split(' '),
  'counterfoil.1 counterfoil.2 counterfoil.3 counterfoil.4 ashes.1 ashes.2 ashes.3 copies.1 copies.2 copies.3 falsefold.1 falsefold.2 falsefold.3 thread.1 thread.2 thread.3'.split(' '),
  'stableboy.1 stableboy.2 stableboy.3 latched.1 latched.2 latched.3 departure.1 departure.2 departure.3 millstone.1 millstone.2 millstone.3 millstone.4 skyhook.1 skyhook.2 skyhook.3'.split(' '),
  'skyhook.4 flour_child.1 flour_child.2 flour_child.3 seedbin.1 seedbin.2 seedbin.3 bellrope.1 bellrope.2 bellrope.3 ferryman.1 ferryman.2 ferryman.3 blackbook.1 blackbook.2 blackbook.3'.split(' '),
  'icehole.1 icehole.2 icehole.3 witness_cart.1 witness_cart.2 witness_cart.3 millgate.1 millgate.2 millgate.3 whitecloth.1 whitecloth.2 whitecloth.3 whitecloth.4 names.1 names.2 names.3'.split(' '),
  'names.4 truce.1 truce.2 truce.3 truce.4 custody.1 custody.2 custody.3 lampblack.1 lampblack.2 lampblack.3 exchange.1 exchange.2 exchange.3 counterpass.1 counterpass.2'.split(' '),
  'counterpass.3 letterhome.1 letterhome.2 letterhome.3 wharf.1 wharf.2 wharf.3 boundary.1 boundary.2 boundary.3 drumskin.1 drumskin.2 drumskin.3 breadwitness.1 breadwitness.2 breadwitness.3'.split(' '),
  'harness.1 harness.2 harness.3 twelvebowls.1 twelvebowls.2 twelvebowls.3 twelvebowls.4 reeve.1 reeve.2 reeve.3 spiltink.1 spiltink.2 spiltink.3 coldyard.1 coldyard.2 coldyard.3'.split(' '),
  'coldyard.4 mapboard.1 mapboard.2 mapboard.3 loanboots.1 loanboots.2 loanboots.3 crossing.1 crossing.2 crossing.3 sieve.1 sieve.2 sieve.3 widowsleeve.1 widowsleeve.2 widowsleeve.3'.split(' '),
  'widowsleeve.4 whitethread.1 whitethread.2 whitethread.3 whitethread.4 reedpen.1 reedpen.2 reedpen.3 twoaccounts.1 twoaccounts.2 twoaccounts.3 twoaccounts.4 witnessdoor.1 witnessdoor.2 witnessdoor.3 burntwagon.1'.split(' '),
  'burntwagon.2 burntwagon.3 loanvoice.1 loanvoice.2 loanvoice.3 broth.1 broth.2 broth.3 finalhearing.1 finalhearing.2 finalhearing.3 decree.1 decree.2 decree.3 decree.4 warddoor.1'.split(' '),
  'warddoor.2 warddoor.3 otherregister.1 otherregister.2 otherregister.3 sealedpacket.1 sealedpacket.2 sealedpacket.3 pocketbook.1 pocketbook.2 pocketbook.3'.split(' '),
  ...['note','hearing','final'].map(stage=>['public','hidden','custody'].flatMap(route=>
    [1,2,3].map(number=>'case_'+route+'_'+stage+'.'+number)))
];
export function actionArt(id){return featured[id] || 'card-'+id.replace('.','-');}
