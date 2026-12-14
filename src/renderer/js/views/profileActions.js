import { toast, errMsg, confirmBox } from '../ui.js';
import { S, hooks, cancelPersist } from '../state.js';

export async function removeProfile(p) {
  const r = await confirmBox(`Delete "${p.name}"?`, 'This removes the profile from NexoMC.', {
    okLabel: 'Delete', checkbox: 'Also delete its game files (worlds, mods, screenshots)'
  });
  if (!r) return;
  try {
    cancelPersist();
    S.profiles = await nexo.deleteProfile(p.id, r.checked);
    if (!S.profiles.find(x => x.id === S.cur)) S.cur = S.profiles[0].id;
    hooks.all();
    toast('Profile deleted', 'ok');
  } catch (e) { toast('Delete failed: ' + errMsg(e), 'err'); }
}
