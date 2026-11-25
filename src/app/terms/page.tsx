import type { Metadata } from "next";
import { LegalDoc, LegalSection, P } from "@/components/legal/legal-doc";

export const metadata: Metadata = {
  title: "User agreement — Gamerholic",
  description:
    "User agreement for Gamerholic, a web3 esports platform for skill contests, hosts, and ICP settlements.",
};

export default function TermsPage() {
  return (
    <LegalDoc
      kicker="Legal"
      title="User agreement"
      updated="2 November 2026"
      lede="This is the agreement between you and Gamerholic for using gamerholic.fun. Gamerholic is a web3 esports platform. You compete in skill contests — heads-up matches and tournaments — for ICP or GAMER tokens, and you can earn by hosting tournaments and game rooms. Creating a profile, joining a match, or hosting an event means you accept this agreement and the privacy policy."
    >
      <LegalSection id="service" title="1. The service">
        <P>
          Gamerholic runs on the Internet Computer. Your sign-in is an Internet
          Identity. Your principal is your gamer ID. Matches, rooms, and
          tournaments settle on chain. The interface at gamerholic.fun is how
          you create events, join them, report results, and claim what the
          rules award you.
        </P>
        <P>
          Contests are between players. Gamerholic does not play against you
          and does not take the other side of your match. Outcomes depend on
          the skill of the people playing the game, under the rules of that
          event. This is not a house-banked game of chance.
        </P>
      </LegalSection>

      <LegalSection id="eligibility" title="2. Who may use it">
        <P>
          You must be at least 18 years old. Skilled gaming for prizes is
          legal in most of the world, and it is not legal everywhere. You may
          use Gamerholic only where skill contests for ICP or GAMER tokens are
          legal for you. You are responsible for knowing the rules where you
          are. If they are not legal where you are, do not enter, host, or
          stake.
        </P>
        <P>
          When you save a profile you confirm your age and that you accept
          this agreement. One person, one Internet Identity you control. Do
          not use someone else’s identity, and do not let someone else play
          from yours in a way that hides who is competing.
        </P>
      </LegalSection>

      <LegalSection id="account" title="3. Your account">
        <P>
          Internet Identity passkeys stay on your devices. Gamerholic never
          receives your recovery phrase and cannot reset it for you. If you
          lose access to your identity, you lose access to the principal that
          holds your profile, entries, and claims. Read the security tips
          before you stake.
        </P>
        <P>
          Your public profile can include a username, bio, games, console,
          avatar, and cover. You choose what to show. Usernames must not
          impersonate another player, a team, or Gamerholic.
        </P>
      </LegalSection>

      <LegalSection id="contests" title="4. Heads-up games and tournaments">
        <P>
          A heads-up contest is a 1v1 skill match. Both players deposit the
          entry into escrow, play the agreed game, and the winner is paid
          from that pot after fees. A tournament is a bracket or invited
          field run by a host. Players pay the posted entry, or enter free
          when the event is funded by a vault or a pass. The winner or
          winners are paid under the format posted on that event.
        </P>
        <P>
          Before you join, the event shows the game, the entry, the prize, and
          the fees. That posting is part of this agreement for that event. If
          the posting and this page ever differ on the fee for a specific
          event, the rate shown on the event before you enter is the one that
          applies to it.
        </P>
        <P>
          You play the real game. You do not use cheats, bots, account
          sharing, collusion, or thrown matches. You report results honestly.
          A player who abandons a live match, or who files a false result, can
          lose the entry and be removed from future events.
        </P>
      </LegalSection>

      <LegalSection id="prizes" title="5. Prizes">
        <P>
          Prizes are paid in ICP, in GAMER tokens, or in both, as the event
          states. ICP is the Internet Computer’s token. GAMER is Gamerholic’s
          token, used here as a prize and play token. Neither is a promise of
          profit, a share of Gamerholic, or an offer to invest. Token prices
          move. A prize can be worth less — or more — by the time you claim
          or sell it. Network fees can apply when tokens move.
        </P>
        <P>
          You claim prizes to a principal you control. Transfers on the
          Internet Computer are final once the ledger accepts them. Check the
          destination before you withdraw.
        </P>
      </LegalSection>

      <LegalSection id="hosts" title="6. Hosting tournaments and rooms">
        <P>
          Hosts make money by running events. If you host a tournament, you
          set a host fee within the limit the platform allows, fill the
          bracket, and earn that fee when the tournament settles. If you host
          a game room, you can take a room cut when the group pot settles.
          The fee you set is shown to players before they enter. You only earn
          it if the event completes under the rules.
        </P>
        <P>
          Hosting is an operator role, not employment and not a partnership.
          You are responsible for the event you post: the game, the format,
          the start time, and a fair result. You do not pocket entry funds
          outside the published split. You do not cancel a filled event to
          keep the pot. If you cancel before play, entries are returned under
          the cancel rules for that event type.
        </P>
      </LegalSection>

      <LegalSection id="fee" title="7. Platform fee">
        <P>
          Gamerholic adds a platform fee, in ICP, to game and tournament
          settlements. The fee is taken from the pot when the event settles.
          It is not charged as a surprise after you have been paid. The rate
          in effect is the on-chain fee policy and the rate shown on the event.
        </P>
        <P>
          Current defaults, until an event shows a different rate: heads-up
          matches, 10% of the pot; tournaments and rooms, 5% of the pot. A
          community-vault allocation, currently 1%, may also be taken to fund
          free-entry events. A monitor fee, currently 2%, may be paid when a
          monitor is assigned to that match. Arcade play has its own platform
          fee on the play fee, currently 1.5%. These rates can be updated on
          chain. The rate you see before you enter is the rate for that event.
        </P>
        <P>
          The platform fee is for operating the arenas, escrow, and
          settlement. It is separate from the host’s fee and from any monitor
          fee. Hosts are not paid the platform fee. Players are not paid the
          platform fee.
        </P>
      </LegalSection>

      <LegalSection id="settlement" title="8. How a pot is split">
        <P>
          Entry deposits sit in escrow for that event until it settles. When
          it settles, the pot is divided by the posted rules. In general the
          host fee (if the event has a host), the platform fee in ICP, any
          vault allocation, and any monitor fee come out of the pot, and the
          remainder is paid to the winner or winners. Team events can split
          the winner’s share across the roster the event defined.
        </P>
        <P>
          You claim what the settlement records for your principal. Gamerholic
          does not run a discretionary cashier. The canister applies the
          rules. If a settlement fails because of a network or ledger error,
          the claim can be retried. It is not a second prize.
        </P>
      </LegalSection>

      <LegalSection id="monitors" title="9. Monitors">
        <P>
          A monitor watches a live match, records the score, and can decide a
          dispute when the players disagree. Monitors are paid the posted
          monitor fee for that work. A monitor must be neutral. A monitor who
          is playing in the match, or who is paid on the side by a player,
          must not call that match.
        </P>
      </LegalSection>

      <LegalSection id="other" title="10. Arcade and other surfaces">
        <P>
          High Score Arcade boards, attribute battles, and similar surfaces
          follow the rules posted on that surface. Try fees, fail banks, and
          crown transfers are part of the arcade rules you see before you
          play. They are still skill products: you are paying to attempt a
          score, not buying a random prize from the house.
        </P>
      </LegalSection>

      <LegalSection id="conduct" title="11. Conduct">
        <P>
          Do not cheat, harass, dox, threaten, or spam. Do not upload anything
          you do not have the right to post. Do not probe, overload, or
          bypass the canisters, the site, or another player’s identity. Do
          not use the platform to move funds for a purpose other than the
          contests and shops it offers.
        </P>
      </LegalSection>

      <LegalSection id="disputes" title="12. Player disputes">
        <P>
          If players disagree on a result, the monitor’s call controls when a
          monitor is assigned. If no monitor is assigned, the result stands
          when both players report the same winner, or when the event rules
          say a report window has closed. Gamerholic can freeze a pot while a
          report is reviewed, and can refund or award it according to the
          evidence. Good-faith play is required. A pattern of false reports
          is a reason to close the account.
        </P>
      </LegalSection>

      <LegalSection id="risk" title="13. Blockchain and token risk">
        <P>
          Internet Computer transactions cannot be reversed by Gamerholic
          after the ledger accepts them. Canisters can be upgraded. Fees and
          network conditions can change. GAMER and ICP can lose value. You
          can lose your entry if you lose the match. You can lose access if
          you lose your Internet Identity. Do not stake money you cannot
          afford to lose.
        </P>
      </LegalSection>

      <LegalSection id="shop" title="14. Merch">
        <P>
          Physical goods in the shop are separate from contest prizes. A
          shirt is not a stake and not a token. Orders follow the product
          page, including size, shipping, and the contact details you give
          for delivery.
        </P>
      </LegalSection>

      <LegalSection id="ip" title="15. Intellectual property">
        <P>
          Gamerholic, the power-G mark, and the site are ours. Game titles you
          compete in belong to their publishers. You do not get a license to
          those games from us. You only get a limited right to use the
          Gamerholic interface for contests, hosting, and the shop. Do not
          copy the site or the brand for another product.
        </P>
      </LegalSection>

      <LegalSection id="suspension" title="16. Closing access">
        <P>
          We can refuse a profile, remove an event, or block a principal that
          breaks this agreement, cheats, or uses the platform where skill
          contests are illegal. Open escrow is still settled or refunded
          under the event rules. We do not keep a winner’s posted prize
          because of an unrelated dispute.
        </P>
      </LegalSection>

      <LegalSection id="warranty" title="17. Disclaimers">
        <P>
          The site and canisters are provided as they run. Matches can be
          delayed by the games you play, by other players, or by the network.
          We do not guarantee a filled bracket, a particular host earning, a
          token price, or uninterrupted access.
        </P>
      </LegalSection>

      <LegalSection id="liability" title="18. Liability">
        <P>
          To the extent the law allows, Gamerholic is not liable for indirect
          or consequential loss, including lost profits, lost token value, or
          a match you lost. Our total liability for a claim about a specific
          event is limited to the platform fee we actually retained from that
          event. Nothing in this section limits liability that cannot legally
          be limited, including fraud.
        </P>
      </LegalSection>

      <LegalSection id="law" title="19. Law that applies">
        <P>
          If a mandatory consumer or gambling law in your place gives you a
          right this page does not, that law wins for you. The rest of the
          agreement still applies. You and Gamerholic will try to resolve a
          dispute by writing to support@gamerholic.fun before filing a case.
        </P>
      </LegalSection>

      <LegalSection id="changes" title="20. Changes">
        <P>
          We can update this agreement as the product changes. The date at
          the top is the version in effect. Continuing to enter or host after
          the date changes means you accept the new version. A fee change
          does not rewrite an event you already joined. That event keeps the
          rate it showed when you entered.
        </P>
      </LegalSection>

      <LegalSection id="contact" title="21. Contact">
        <P>
          Questions about this agreement: support@gamerholic.fun. The site is
          https://gamerholic.fun.
        </P>
      </LegalSection>
    </LegalDoc>
  );
}
