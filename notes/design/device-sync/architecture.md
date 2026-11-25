# Multi-device access — Gamerholic

**Status:** Product path **id.ai same Internet Identity** (2026-08-27). In-app pairing of two IIs is **not** used.  
**Frozen origin:** `https://gamerholic.fun`  
**Sisters:** Afta Cash · Betable · Yoinx — same rule, different `--app` domain.

---

## Product path

Phone and desktop log in with the **same Internet Identity**. Users do not link devices inside Gamerholic to play or spend.

| Step | Where |
|------|--------|
| Add a device | [id.ai](https://id.ai) → Manage → Access methods → Add new → passkey → Continue on another device (Apple: iCloud Keychain) |
| Confirm | Wallet principal matches on both devices |
| CLI as that wallet | [id.ai Settings](https://id.ai/manage/settings) → **CLI access**, then `icp identity link web gamerholic --app gamerholic.fun` |
| Do not | Create a second II on the desktop · `dfx identity new` for the user’s wallet |

`icp identity link web` is II CLI auth (time-limited delegation). It is not an in-app account link. `--app gamerholic.fun` is required or the principal will not match [gamerholic.fun](https://gamerholic.fun). Expired: `icp identity reauth gamerholic`.

Wallet shows **only the connected session**. Play-sub balances are `f(principal)` — a second II looks like an empty wallet. Stable hosts: [ii-principal-stability.md](../ii-principal-stability.md).
