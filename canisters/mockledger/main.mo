import Principal "mo:base/Principal";
import Blob "mo:base/Blob";
import Array "mo:base/Array";
import Nat "mo:base/Nat";
import Nat8 "mo:base/Nat8";
import Text "mo:base/Text";

/// Local-only ICP ledger stand-in for paid-path staging. Not for mainnet.
persistent actor MockLedger {
  type Sub = Blob;
  type Entry = { owner : Principal; sub : Blob; amount : Nat };

  var balances : [Entry] = [];
  var totalSupply : Nat = 0;

  private func same(a : Principal, b : Principal, x : Blob, y : Blob) : Bool {
    Principal.equal(a, b) and Blob.equal(x, y)
  };

  private func balanceOf(owner : Principal, sub : Blob) : Nat {
    for (e in balances.vals()) {
      if (same(e.owner, owner, e.sub, sub)) { return e.amount };
    };
    0
  };

  private func setBalance(owner : Principal, sub : Blob, amount : Nat) {
    var out : [Entry] = [];
    var found = false;
    for (e in balances.vals()) {
      if (same(e.owner, owner, e.sub, sub)) {
        found := true;
        if (amount > 0) { out := Array.append(out, [{ owner; sub; amount }]) };
      } else {
        out := Array.append(out, [e]);
      };
    };
    if (not found and amount > 0) { out := Array.append(out, [{ owner; sub; amount }]) };
    balances := out;
  };

  private func pad(p : Principal) : Blob {
    let b = Blob.toArray(Principal.toBlob(p));
    Blob.fromArray(Array.tabulate<Nat8>(32, func(i) { if (i < b.size()) { b[i] } else { 0 } }))
  };

  public query func icrc1_balance_of(args : { owner : Principal; subaccount : ?Blob }) : async Nat {
    balanceOf(args.owner, switch (args.subaccount) { case (?s) { s }; case null { Blob.fromArray([]) } })
  };

  public query func icrc1_fee() : async Nat { 10_000 };

  public query func total_supply() : async Nat { totalSupply };

  public shared({ caller }) func icrc1_transfer(args : {
    from_subaccount : ?Blob;
    to : { owner : Principal; subaccount : ?Blob };
    amount : Nat;
    fee : ?Nat;
    memo : ?Blob;
    created_at_time : ?Nat64;
  }) : async { #Ok : Nat; #Err : Text } {
    let fromSub = switch (args.from_subaccount) { case (?s) { s }; case null { Blob.fromArray([]) } };
    let toSub = switch (args.to.subaccount) { case (?s) { s }; case null { Blob.fromArray([]) } };
    let fee = switch (args.fee) { case (?f) { f }; case null { 10_000 } };
    let fromBal = balanceOf(caller, fromSub);
    if (fromBal < args.amount + fee) { return #Err("insufficient funds") };
    setBalance(caller, fromSub, fromBal - args.amount - fee);
    setBalance(args.to.owner, toSub, balanceOf(args.to.owner, toSub) + args.amount);
    #Ok(0)
  };

  /// Mint to an explicit subaccount.
  public shared func mint(owner : Principal, subaccount : ?Blob, amount : Nat) : async () {
    let sub = switch (subaccount) { case (?s) { s }; case null { Blob.fromArray([]) } };
    setBalance(owner, sub, balanceOf(owner, sub) + amount);
    totalSupply += amount;
  };

  /// Mint to the owner's play subaccount for a user principal (same derivation as gh_backend).
  public shared func mintPlay(owner : Principal, user : Principal, amount : Nat) : async () {
    let sub = pad(user);
    setBalance(owner, sub, balanceOf(owner, sub) + amount);
    totalSupply += amount;
  };

  public query func getPlay(owner : Principal, user : Principal) : async Nat {
    balanceOf(owner, pad(user))
  };

  public query func get(owner : Principal, subaccount : ?Blob) : async Nat {
    let sub = switch (subaccount) { case (?s) { s }; case null { Blob.fromArray([]) } };
    balanceOf(owner, sub)
  };
}
