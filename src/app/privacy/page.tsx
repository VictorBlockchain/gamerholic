import type { Metadata } from "next";
import { LegalDoc, LegalSection, P } from "@/components/legal/legal-doc";

export const metadata: Metadata = {
  title: "Privacy — Gamerholic",
  description:
    "Privacy policy for Gamerholic. What we store about your Internet Identity, profile, matches, and shop orders.",
};

export default function PrivacyPage() {
  return (
    <LegalDoc
      kicker="Legal"
      title="Privacy policy"
      updated="2 November 2026"
      lede="Gamerholic is a web3 esports platform at gamerholic.fun. A lot of what you do here is public on the Internet Computer because that is how settlement works. This policy explains what we store in addition to that, why, and what you can do about it."
    >
      <LegalSection id="who" title="1. Who this covers">
        <P>
          This policy applies to gamerholic.fun and the Gamerholic canisters
          you reach through it. It covers players, hosts, and monitors. It
          also covers shop orders. Internet Identity itself is run by the
          Internet Computer, not by Gamerholic. Their flow has its own notice
          at identity.ic0.app.
        </P>
      </LegalSection>

      <LegalSection id="give" title="2. Information you give us">
        <P>
          When you connect, we receive your Internet Identity principal. That
          principal is your gamer ID. We do not receive your passkeys, your
          biometrics, or an Internet Identity recovery phrase. Never paste a
          recovery phrase into Gamerholic. We will not ask for one.
        </P>
        <P>
          A profile can include a username, short bio, games you play,
          console, avatar, cover image, and the time you confirmed you are 18
          or older and accepted the user agreement. You can link an Afta
          principal or a Betable principal if you choose those connections.
          Those links are optional and are stored so the feature you turned
          on can recognize you.
        </P>
        <P>
          If you email support@gamerholic.fun, we keep that correspondence so
          we can answer it. If you buy merch, the shop collects the delivery
          details the order needs, such as a name, address, and email.
        </P>
      </LegalSection>

      <LegalSection id="play" title="3. Information created by play">
        <P>
          Heads-up matches, tournaments, rooms, and arcade sessions create
          records: who entered, the stake, the host, the result, and how the
          pot was split, including the platform fee in ICP. Those records are
          written to Gamerholic canisters on the Internet Computer so winners,
          hosts, and monitors can be paid. Canister state of that kind is
          public. Anyone can read a principal’s contest history on chain.
        </P>
        <P>
          Community chat, if you use it, stores the messages you send and the
          principal or profile they came from. Do not put a recovery phrase,
          a private key, or another person’s private information in chat.
        </P>
      </LegalSection>

      <LegalSection id="device" title="4. Information on your device">
        <P>
          The site stores a few values in your browser so you stay signed in
          and so optional links (such as a connected Afta or Betable
          principal) survive a refresh. That storage stays on your device
          until you clear it or disconnect. We do not run a third-party
          advertising tracker.
        </P>
      </LegalSection>

      <LegalSection id="public" title="5. What is already public">
        <P>
          Your principal, contest entries, settlements, and token transfers
          are visible on the Internet Computer the same way other canister
          and ledger activity is visible. Gamerholic cannot make a settled
          match private after it is recorded. Usernames are public because
          other players need to know who they are matching.
        </P>
      </LegalSection>

      <LegalSection id="use" title="6. Why we use it">
        <P>
          We use this information to run the product: to show your profile,
          to escrow an entry, to settle a pot, to pay a host fee and the
          platform fee, to let a monitor record a score, to keep chat and
          arcade boards usable, to remember that you accepted the age and
          terms check, and to ship a shop order or answer support.
        </P>
        <P>
          We do not sell your profile. We do not use your match history to
          build an advertising profile for other companies.
        </P>
      </LegalSection>

      <LegalSection id="share" title="7. Who else sees it">
        <P>
          The Internet Computer network processes canister calls and ledger
          transfers. That is required for play and settlement.
        </P>
        <P>
          Profile fields (username, bio, games, avatar, cover, terms
          acceptance, and platform role) are stored in our application
          database so the site can load them without reading every canister
          call. Contest money and results stay on the canisters.
        </P>
        <P>
          A shop order is shared with the fulfillment partner only as needed
          to print and deliver the item. Support email is seen by the people
          who answer support@gamerholic.fun.
        </P>
        <P>
          We can disclose information if a lawful request requires it, or to
          investigate cheating, a stolen identity, or a broken settlement.
        </P>
      </LegalSection>

      <LegalSection id="keep" title="8. How long it stays">
        <P>
          On-chain match and settlement records stay for as long as the
          canisters keep that state. They are the books of the contest.
          Profile data stays until you change it or ask us to remove the
          off-chain copy. Removing a username does not erase a principal’s
          public settlement history. Support mail and shop orders are kept
          long enough to complete the order, handle a return, and meet tax
          or accounting duties.
        </P>
      </LegalSection>

      <LegalSection id="choices" title="9. Your choices">
        <P>
          You can edit your profile in the app. You can disconnect optional
          Afta or Betable links. You can clear browser storage, which signs
          you out on that device. You can ask support@gamerholic.fun to
          delete the off-chain profile tied to your principal. We may need
          to keep a record that the principal accepted the 18+ terms, and we
          cannot delete public canister history.
        </P>
        <P>
          You do not have to buy merch or use chat to play.
        </P>
      </LegalSection>

      <LegalSection id="security" title="10. Security">
        <P>
          Sign-in is Internet Identity. Protect your passkeys and register a
          second device. Gamerholic staff will not ask you to reveal a
          recovery phrase or to send ICP to a personal wallet to “verify” you.
          Practical steps are on the security tips page.
        </P>
      </LegalSection>

      <LegalSection id="age" title="11. Age">
        <P>
          Gamerholic is for people 18 and older. We do not want profiles or
          match records from children. If you believe a minor has used the
          site, email support@gamerholic.fun and we will remove the off-chain
          profile.
        </P>
      </LegalSection>

      <LegalSection id="world" title="12. Where you play from">
        <P>
          The Internet Computer and the site are reachable from many
          countries. By using Gamerholic you understand your principal and
          contest records are processed on that network, and your profile is
          stored so the site can load it. Skill contests themselves are only
          offered where they are legal for you, as the user agreement says.
        </P>
      </LegalSection>

      <LegalSection id="changes" title="13. Changes">
        <P>
          If this policy changes, the date at the top changes with it.
          Continued use after that date means you accept the update. A change
          that starts using data for a new purpose will be described here
          before we rely on it.
        </P>
      </LegalSection>

      <LegalSection id="contact" title="14. Contact">
        <P>
          Privacy questions and deletion requests: support@gamerholic.fun.
        </P>
      </LegalSection>
    </LegalDoc>
  );
}
