import Trie "mo:base/Trie";
import Text "mo:base/Text";
import Principal "mo:base/Principal";
import Time "mo:base/Time";

shared ({caller = installer}) persistent actor class Ledger() {
  stable let writer : Principal = installer;
  type Entry = { result : Text; recordedAt : Int };
  stable var matches : Trie.Trie<Text, Entry> = Trie.empty();
  func key(id : Text) : Trie.Key<Text> { {key=id; hash=Text.hash(id)} };
  public shared ({caller}) func settle(id : Text, result : Text) : async Bool {
    assert caller == writer;
    assert id.size() <= 64 and result.size() <= 8000;
    switch (Trie.get(matches,key(id),Text.equal)) {
      case (?existing) { existing.result == result };
      case null {
        let entry = {result=result; recordedAt=Time.now()};
        matches := Trie.put(matches,key(id),Text.equal,entry).0;
        true
      };
    }
  };
  public query func lookup(id : Text) : async ?Entry { Trie.get(matches,key(id),Text.equal) };
}
