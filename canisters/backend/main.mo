import HashMap "mo:base/HashMap";
import Iter "mo:base/Iter";
import Time "mo:base/Time";
import Array "mo:base/Array";
import Text "mo:base/Text";
import Char "mo:base/Char";
import Nat64 "mo:base/Nat64";
import Int "mo:base/Int";
import Nat "mo:base/Nat";
import Buffer "mo:base/Buffer";
import Nat32 "mo:base/Nat32";
import Nat8 "mo:base/Nat8";
import Blob "mo:base/Blob";
import Principal "mo:base/Principal";
import Debug "mo:base/Debug";
import Float "mo:base/Float";
import Order "mo:base/Order";
import Random "mo:base/Random";
// import SHA224 "mo:sha2/SHA224";

persistent actor Gamerholic {
  type Address = Text;
  type TournamentId = Text;
  type ChallengeId = Text;

  type TournamentInfo = {
    creator : Address;
    entryFee : Nat;
    maxParticipants : Nat;
    xftToJoin : Nat;
    createdAt : Nat64;
    deadline : Nat64;
    gameType : Text;
    metadata : Text;
    payToken : Text;
    isFFA : Bool;
    status : Nat;
    totalPrizePool : Nat;
    hostFeeBps : Nat;
    // ── New product fields ──
    title : Text;
    console : Text;
    scheduledAt : Nat64;
    betable : Bool;
    marketId : Text;
    teamEntry : Bool;
    registrationOpen : Bool;
    streamUrl : Text;
    coverUrl : Text;
  };

  /// One CBL tournament fixture as the platform renders it. The fixture id is
  /// its heads-up challenge id, so a result is always traceable to a challenge.
  type CblFixtureView = {
    challengeId : ChallengeId;
    player1 : Address;
    player2 : Address;
    winner : ?Address;
    status : Text;
  };
  type CblBracketView = {
    rounds : [[CblFixtureView]];
    champion : ?Address;
  };

  // Team functionality types
  type TeamId = Text;
  
  type TeamInfo = {
    id : TeamId;
    name : Text;
    captain : Address;
    members : [Address];
    createdAt : Nat64;
    avatar : Text;
    description : Text;
    gameSpecialties : [Text];
    tournamentWins : Nat;
    tournamentLosses : Nat;
    totalEarnings : Nat;
    isActive : Bool;
  };

  type TeamInvitation = {
    teamId : TeamId;
    inviter : Address;
    invitee : Address;
    status : { #Pending; #Accepted; #Rejected; #Expired };
    createdAt : Nat64;
    expiresAt : Nat64;
    /** Share of team prize (basis points, 0–10000) offered on invite */
    winSplitBps : Nat;
  };

  /// Per-member share of team winnings (basis points of the team prize pool; must sum to 10000)
  type TeamMemberSplit = {
    member : Address;
    winSplitBps : Nat;
  };

  type TeamClaimLine = {
    member : Address;
    winSplitBps : Nat;
    amount : Nat;
  };

  type TeamClaimPreview = {
    pot : Nat;
    hostFeeBps : Nat;
    hostCut : Nat;
    platformRake : Nat;
    teamPrizePool : Nat;
    teamId : TeamId;
    lines : [TeamClaimLine];
    splitsValid : Bool;
    splitsTotalBps : Nat;
  };

  // Comprehensive Monitoring & Operations Functions
  public func getSystemMetrics() : async SystemMetrics {
    let now = Nat64.fromNat(Int.abs(Time.now()));
    
    // Calculate metrics
    var totalChallenges = 0;
    var activeChallenges = 0;
    var completedChallenges = 0;
    var disputedChallenges = 0;
    
    for ((_, challenge) in challenges.entries()) {
      totalChallenges += 1;
      switch (challenge.status) {
        case (1) activeChallenges += 1; // Active
        case (3) completedChallenges += 1; // Scored
        case (4) completedChallenges += 1; // Confirmed
        case (5) disputedChallenges += 1; // Disputed
        case (_) {};
      };
    };
    
    var totalTournaments = 0;
    var activeTournaments = 0;
    var completedTournaments = 0;
    var totalParticipants = 0;
    var totalPrizePool = 0;
    
    for ((_, tournament) in tournaments.entries()) {
      totalTournaments += 1;
      switch (tournament.status) {
        case (1) activeTournaments += 1; // Open
        case (2) activeTournaments += 1; // In Progress
        case (3) completedTournaments += 1; // Completed
        case (_) {};
      };
      totalPrizePool += tournament.totalPrizePool;
    };
    
    // Count unique participants
    var uniqueParticipants = HashMap.HashMap<Address, Bool>(256, Text.equal, Text.hash);
    for ((_, participants) in tournamentParticipants.entries()) {
      for (participant in participants.vals()) {
        uniqueParticipants.put(participant, true);
      };
    };
    totalParticipants := uniqueParticipants.size();
    
    var totalRake : Nat = 0;
    
    let metrics : SystemMetrics = {
      totalChallenges = totalChallenges;
      activeChallenges = activeChallenges;
      completedChallenges = completedChallenges;
      disputedChallenges = disputedChallenges;
      totalTournaments = totalTournaments;
      activeTournaments = activeTournaments;
      completedTournaments = completedTournaments;
      totalParticipants = totalParticipants;
      totalPrizePool = totalPrizePool;
      totalRakeCollected = totalRake;
      systemUptime = now - systemStartTime;
      lastHealthCheck = now;
    };
    
    systemMetrics.put("current", metrics);
    metrics
  };

  public func getPerformanceMetrics() : async PerformanceMetrics {
    let now = Nat64.fromNat(Int.abs(Time.now()));
    
    // Calculate average completion times
    var avgChallengeTime : Nat64 = 0;
    if (challengeCompletionTimes.size() > 0) {
      var totalTime = 0;
      for (time in challengeCompletionTimes.vals()) {
        totalTime += Nat64.toNat(time);
      };
      avgChallengeTime := Nat64.fromNat(totalTime / challengeCompletionTimes.size());
    };
    
    var avgTournamentTime : Nat64 = 0;
    if (tournamentCompletionTimes.size() > 0) {
      var totalTime = 0;
      for (time in tournamentCompletionTimes.vals()) {
        totalTime += Nat64.toNat(time);
      };
      avgTournamentTime := Nat64.fromNat(totalTime / tournamentCompletionTimes.size());
    };
    
    // Calculate dispute rate
    var disputeRate : Float = 0;
    let totalChallenges = challenges.size();
    var disputedCount = 0;
    for ((_, challenge) in challenges.entries()) {
      if (challenge.status == 5) { disputedCount += 1 }; // Disputed
    };
    if (totalChallenges > 0) {
      disputeRate := Float.fromInt(disputedCount) / Float.fromInt(totalChallenges) * 100.0;
    };
    
    // Calculate completion rates
    var tournamentCompletionRate : Float = 0;
    let totalTournaments = tournaments.size();
    var completedCount = 0;
    for ((_, tournament) in tournaments.entries()) {
      if (tournament.status == 3) { completedCount += 1 }; // Completed
    };
    if (totalTournaments > 0) {
      tournamentCompletionRate := Float.fromInt(completedCount) / Float.fromInt(totalTournaments) * 100.0;
    };
    
    // Active users (simplified - based on recent activity)
    let activeUsers = userActivityLog.size();
    
    // Calculate daily/weekly/monthly active users (simplified)
    let dayAgo = now - 86400;
    let weekAgo = now - 604800;
    let monthAgo = now - 2592000;
    
    var dailyActive = 0;
    var weeklyActive = 0;
    var monthlyActive = 0;
    
    for ((_, activities) in userActivityLog.entries()) {
      var isDaily = false;
      var isWeekly = false;
      var isMonthly = false;
      
      for (activity in activities.vals()) {
        let (timestamp, _) = activity;
        if (timestamp > dayAgo) { isDaily := true };
        if (timestamp > weekAgo) { isWeekly := true };
        if (timestamp > monthAgo) { isMonthly := true };
      };
      
      if (isDaily) { dailyActive += 1 };
      if (isWeekly) { weeklyActive += 1 };
      if (isMonthly) { monthlyActive += 1 };
    };
    
    let performance : PerformanceMetrics = {
      averageChallengeCompletionTime = avgChallengeTime;
      averageTournamentCompletionTime = avgTournamentTime;
      challengeDisputeRate = disputeRate;
      tournamentCompletionRate = tournamentCompletionRate;
      activeUsers = activeUsers;
      dailyActiveUsers = dailyActive;
      weeklyActiveUsers = weeklyActive;
      monthlyActiveUsers = monthlyActive;
    };
    
    performanceMetrics.put("current", performance);
    performance
  };

  public func getHealthStatus() : async HealthStatus {
    let now = Nat64.fromNat(Int.abs(Time.now()));
    var components : [{
      name : Text;
      status : { #Healthy; #Degraded; #Unhealthy; #Critical };
      message : Text;
      lastCheck : Nat64;
    }] = [];
    
    // Check challenge system health
    var challengeHealth : { #Healthy; #Degraded; #Unhealthy; #Critical } = #Healthy;
    var challengeMessage = "All systems operational";
    let disputeRate = await getPerformanceMetrics();
    if (disputeRate.challengeDisputeRate > 10.0) {
      challengeHealth := #Degraded;
      challengeMessage := "High dispute rate detected: " # Float.toText(disputeRate.challengeDisputeRate) # "%";
    };
    if (disputeRate.challengeDisputeRate > 25.0) {
      challengeHealth := #Unhealthy;
    };
    
    components := Array.append(components, [{
      name = "Challenge System";
      status = challengeHealth;
      message = challengeMessage;
      lastCheck = now;
    }]);
    
    // Check tournament system health
    var tournamentHealth : { #Healthy; #Degraded; #Unhealthy; #Critical } = #Healthy;
    var tournamentMessage = "Tournament system operational";
    if (disputeRate.tournamentCompletionRate < 50.0) {
      tournamentHealth := #Degraded;
      tournamentMessage := "Low tournament completion rate: " # Float.toText(disputeRate.tournamentCompletionRate) # "%";
    };
    
    components := Array.append(components, [{
      name = "Tournament System";
      status = tournamentHealth;
      message = tournamentMessage;
      lastCheck = now;
    }]);
    
    // Check system load
    var systemHealth : { #Healthy; #Degraded; #Unhealthy; #Critical } = #Healthy;
    let metrics = await getSystemMetrics();
    if (metrics.activeChallenges > 1000) {
      systemHealth := #Degraded;
    };
    if (metrics.activeTournaments > 100) {
      systemHealth := #Degraded;
    };
    
    components := Array.append(components, [{
      name = "System Load";
      status = systemHealth;
      message = "System load within normal parameters";
      lastCheck = now;
    }]);
    
    // Calculate overall score
    var overallScore = 100;
    for (component in components.vals()) {
      switch (component.status) {
        case (#Healthy) { overallScore -= 0 };
        case (#Degraded) { overallScore -= 15 };
        case (#Unhealthy) { overallScore -= 40 };
        case (#Critical) { overallScore -= 70 };
      };
    };
    
    // Generate recommendations
    var recommendations : [Text] = [];
    if (disputeRate.challengeDisputeRate > 10.0) {
      recommendations := Array.append(recommendations, ["Consider reviewing challenge resolution processes to reduce dispute rate"]);
    };
    if (disputeRate.tournamentCompletionRate < 50.0) {
      recommendations := Array.append(recommendations, ["Investigate reasons for low tournament completion rates"]);
    };
    if (metrics.activeChallenges > 1000) {
      recommendations := Array.append(recommendations, ["High number of active challenges - consider scaling resources"]);
    };
    
    let overallStatus = if (overallScore >= 90) { #Healthy } 
      else if (overallScore >= 70) { #Degraded }
      else if (overallScore >= 40) { #Unhealthy }
      else { #Critical };
    
    {
      status = overallStatus;
      components = components;
      overallScore = overallScore;
      recommendations = recommendations;
    }
  };

  public func createSystemAlert(alertType : { #HighDisputeRate; #LowCompletionRate; #SystemOverload; #SecurityBreach; #PerformanceDegradation; #Custom }, 
                               severity : { #Critical; #High; #Medium; #Low; #Info }, 
                               message : Text, 
                               metadata : ?Text) : async Text {
    let now = Nat64.fromNat(Int.abs(Time.now()));
    let alertId = "alert_" # Nat64.toText(now) # "_" # Nat.toText(systemAlertList.size());
    
    let alert : SystemAlert = {
      id = alertId;
      kind = alertType;
      severity = severity;
      message = message;
      timestamp = now;
      resolved = false;
      metadata = metadata;
    };
    
    systemAlerts.put(alertId, alert);
    systemAlertList.add(alert);
    
    alertId
  };

  public func getSystemAlerts(resolved : ?Bool) : async [SystemAlert] {
    var filteredAlerts : [SystemAlert] = [];
    
    for (i in Iter.range(0, systemAlertList.size() - 1)) {
      let alert = systemAlertList.get(i);
      switch (resolved) {
        case (?resolvedFilter) {
          if (alert.resolved == resolvedFilter) {
            filteredAlerts := Array.append(filteredAlerts, [alert]);
          };
        };
        case null {
          filteredAlerts := Array.append(filteredAlerts, [alert]);
        };
      };
    };
    
    filteredAlerts
  };

  public func resolveSystemAlert(alertId : Text) : async Bool {
    switch (systemAlerts.get(alertId)) {
      case (?alert) {
        let resolvedAlert = { alert with resolved = true };
        systemAlerts.put(alertId, resolvedAlert);
        
        // Update in list
        for (i in Iter.range(0, systemAlertList.size() - 1)) {
          if (systemAlertList.get(i).id == alertId) {
            systemAlertList.put(i, resolvedAlert);
            return true;
          };
        };
        false
      };
      case null false;
    }
  };

  public func logUserActivity(user : Address, activity : Text) : async () {
    let now = Nat64.fromNat(Int.abs(Time.now()));
    
    switch (userActivityLog.get(user)) {
      case (?activities) {
        let updatedActivities = Array.append<(Nat64, Text)>(activities, [(now, activity)]);
        // Keep only last 100 activities per user to prevent memory bloat
        let trimmedActivities = if (updatedActivities.size() > 100) {
          Array.subArray<(Nat64, Text)>(updatedActivities, updatedActivities.size() - 100, 100)
        } else {
          updatedActivities
        };
        userActivityLog.put(user, trimmedActivities);
      };
      case null {
        userActivityLog.put(user, [(now, activity)]);
      };
    };
  };

  public func getUserActivity(user : Address, limit : ?Nat) : async [(Nat64, Text)] {
    switch (userActivityLog.get(user)) {
      case (?activities) {
        switch (limit) {
          case (?max) {
            if (activities.size() > max) {
              Array.subArray<(Nat64, Text)>(activities, activities.size() - max, max)
            } else {
              activities
            }
          };
          case null activities;
        }
      };
      case null [];
    }
  };

  // Monitoring and Operations Types
  type SystemMetrics = {
    totalChallenges : Nat;
    activeChallenges : Nat;
    completedChallenges : Nat;
    disputedChallenges : Nat;
    totalTournaments : Nat;
    activeTournaments : Nat;
    completedTournaments : Nat;
    totalParticipants : Nat;
    totalPrizePool : Nat;
    totalRakeCollected : Nat;
    systemUptime : Nat64;
    lastHealthCheck : Nat64;
  };

  type PerformanceMetrics = {
    averageChallengeCompletionTime : Nat64;
    averageTournamentCompletionTime : Nat64;
    challengeDisputeRate : Float;
    tournamentCompletionRate : Float;
    activeUsers : Nat;
    dailyActiveUsers : Nat;
    weeklyActiveUsers : Nat;
    monthlyActiveUsers : Nat;
  };

  type SystemAlert = {
    id : Text;
    kind : { #HighDisputeRate; #LowCompletionRate; #SystemOverload; #SecurityBreach; #PerformanceDegradation; #Custom };
    severity : { #Critical; #High; #Medium; #Low; #Info };
    message : Text;
    timestamp : Nat64;
    resolved : Bool;
    metadata : ?Text;
  };

  type HealthStatus = {
    status : { #Healthy; #Degraded; #Unhealthy; #Critical };
    components : [{
      name : Text;
      status : { #Healthy; #Degraded; #Unhealthy; #Critical };
      message : Text;
      lastCheck : Nat64;
    }];
    overallScore : Nat; // 0-100
    recommendations : [Text];
  };

  // Enhanced bracket management functions
  public func setTournamentSeeds(id : TournamentId, seeds : [(Address, Nat)]) : async Bool {
    switch (tournaments.get(id)) {
      case null { return false };
      case (?t) {
        // Only allow seeding before tournament starts
        if (t.status != 1) { return false }; // Must be in "open" status
        
        tournamentSeeds.put(id, seeds);
        true
      }
    }
  };

  public func getTournamentSeeds(id : TournamentId) : async [(Address, Nat)] {
    switch (tournamentSeeds.get(id)) {
      case (?seeds) seeds;
      case null [];
    }
  };

  public func getTournamentBracketSeeds(id : TournamentId) : async [(Address, Nat)] {
    switch (tournamentBracketSeeds.get(id)) {
      case (?seeds) seeds;
      case null [];
    }
  };

  public func getTournamentBracketPositions(id : TournamentId) : async [(Address, ?ChallengeId, ?Address)] {
    switch (tournamentBracketPositions.get(id)) {
      case (?positions) positions;
      case null [];
    }
  };

  public func getTournamentBracketProgression(id : TournamentId) : async [(Nat, Nat, Nat)] {
    switch (tournamentBracketProgression.get(id)) {
      case (?progression) progression;
      case null [];
    }
  };

  // Function to get current bracket matches with detailed status
  public query func getCurrentBracketMatches(id : TournamentId) : async ?[{
    round : Nat;
    position : Nat;
    player1 : Address;
    player2 : Address;
    challengeId : ?ChallengeId;
    winner : ?Address;
    status : Text;
  }] {
    switch (tournaments.get(id)) {
      case null null;
      case (?t) {
        let rounds = switch (tournamentRounds.get(id)) { case (?r) r; case null [] };
        let positions = switch (tournamentBracketPositions.get(id)) { case (?p) p; case null [] };
        
        if (rounds.size() == 0) { return ?[] };
        
        let currentRound = rounds.size() - 1;
        var matches : [{
          round : Nat;
          position : Nat;
          player1 : Address;
          player2 : Address;
          challengeId : ?ChallengeId;
          winner : ?Address;
          status : Text;
        }] = [];
        
        // Get current round challenges
        let currentRoundChallenges = rounds[currentRound];
        
        // Group positions by matches (pairs of players)
        var i = 0;
        var matchIndex = 0;
        while (i < positions.size()) {
          let (player1, challengeId1, winner1) = positions[i];
          if (i + 1 < positions.size()) {
            let (player2, challengeId2, winner2) = positions[i + 1];
            
            if (player1 != "" and player2 != "") {
              // Find challenge for this match
              var matchChallengeId : ?ChallengeId = null;
              for (challengeId in currentRoundChallenges.vals()) {
                switch (challenges.get(challengeId)) {
                  case (?challenge) {
                    let participants = switch (challengeParticipants.get(challengeId)) { case (?xs) xs; case null [] };
                    if (participants.size() >= 2) {
                      if ((participants[0] == player1 and participants[1] == player2) or 
                          (participants[0] == player2 and participants[1] == player1)) {
                        matchChallengeId := ?challengeId;
                      };
                    };
                  };
                  case null {};
                };
              };
              
              // Determine match status
              var matchStatus = "pending";
              switch (matchChallengeId) {
                case (?cid) {
                  switch (settlementsCh.get(cid)) {
                    case (?settlement) {
                      matchStatus := "completed";
                    };
                    case null {
                      switch (challenges.get(cid)) {
                        case (?challenge) {
                          if (challenge.status == 3 or challenge.status == 4) {
                            matchStatus := "scored";
                          } else if (challenge.status == 0) {
                            matchStatus := "cancelled";
                          } else if (challenge.status == 5) {
                            matchStatus := "disputed";
                          };
                        };
                        case null {};
                      };
                    };
                  };
                };
                case null {};
              };
              
              matches := Array.append(matches, [{
                round = currentRound;
                position = matchIndex;
                player1 = player1;
                player2 = player2;
                challengeId = matchChallengeId;
                winner = if (matchStatus == "completed") { winner1 } else { null };
                status = matchStatus;
              }]);
              
              matchIndex += 1;
            };
          };
          
          i := i + 2;
        };
        
        ?matches
      }
    }
  };

  // Helper function to extract query parameters
  func getQueryParamText(url : Text, param : Text, default : ?Text) : ?Text {
    let parts = Text.split(url, #char '?');
    var queryString = "";
    var i = 0;
    for (part in parts) {
      if (i == 1) {
        queryString := part;
      };
      i += 1;
    };
    
    if (queryString == "") { return default };
    
    let params = Text.split(queryString, #char '&');
    for (paramPair in params) {
      let pairParts = Text.split(paramPair, #char '=');
      var key = "";
      var value = "";
      var j = 0;
      for (part in pairParts) {
        if (j == 0) { key := part };
        if (j == 1) { value := part };
        j += 1;
      };
      if (key == param) { return ?value };
    };
    
    default
  };

  // Helper function to extract tournament ID from path
  func getTournamentIdFromPath(path : Text) : Text {
    // Extract tournament ID from path like "/tournament/bracket/tour123"
    let parts = Text.split(path, #char '/');
    var tournamentId = "";
    var foundTournament = false;
    for (part in parts) {
      if (foundTournament and part != "") {
        tournamentId := part;
        return tournamentId;
      };
      if (part == "bracket" or part == "state") {
        foundTournament := true;
      };
    };
    tournamentId
  };

  // JSON serialization for bracket details
  func bracketDetailsToJson(details : {
    status : Text;
    currentRound : Nat;
    totalRounds : Nat;
    participants : [Address];
    bracketPositions : [(Address, ?ChallengeId, ?Address)];
    matchesByRound : [[{
      challengeId : ChallengeId;
      player1 : Address;
      player2 : Address;
      winner : ?Address;
      status : Text;
    }]];
    winners : [Address];
  }) : Text {
    var json = "{";
    json := json # "\"status\":\"" # details.status # "\",";
    json := json # "\"currentRound\":" # Nat.toText(details.currentRound) # ",";
    json := json # "\"totalRounds\":" # Nat.toText(details.totalRounds) # ",";
    
    // Participants array
    json := json # "\"participants\":[";
    var first = true;
    for (participant in details.participants.vals()) {
      if (not first) { json := json # "," };
      json := json # "\"" # participant # "\"";
      first := false;
    };
    json := json # "],";
    
    // Bracket positions
    json := json # "\"bracketPositions\":[";
    first := true;
    for (position in details.bracketPositions.vals()) {
      if (not first) { json := json # "," };
      let (player, challengeId, winner) = position;
      json := json # "{";
      json := json # "\"player\":\"" # player # "\",";
      json := json # "\"challengeId\":" # (switch (challengeId) { case (?id) "\"" # id # "\""; case null "null" }) # ",";
      json := json # "\"winner\":" # (switch (winner) { case (?w) "\"" # w # "\""; case null "null" });
      json := json # "}";
      first := false;
    };
    json := json # "],";
    
    // Matches by round
    json := json # "\"matchesByRound\":[";
    first := true;
    for (round in details.matchesByRound.vals()) {
      if (not first) { json := json # "," };
      json := json # "[";
      var firstMatch = true;
      for (match in round.vals()) {
        if (not firstMatch) { json := json # "," };
        json := json # "{";
        json := json # "\"challengeId\":\"" # match.challengeId # "\",";
        json := json # "\"player1\":\"" # match.player1 # "\",";
        json := json # "\"player2\":\"" # match.player2 # "\",";
        json := json # "\"winner\":" # (switch (match.winner) { case (?w) "\"" # w # "\""; case null "null" }) # ",";
        json := json # "\"status\":\"" # match.status # "\"";
        json := json # "}";
        firstMatch := false;
      };
      json := json # "]";
      first := false;
    };
    json := json # "],";
    
    // Winners array
    json := json # "\"winners\":[";
    first := true;
    for (winner in details.winners.vals()) {
      if (not first) { json := json # "," };
      json := json # "\"" # winner # "\"";
      first := false;
    };
    json := json # "]";
    
    json # "}"
  };

  // JSON serialization for bracket state
  func tournamentBracketStateToJson(state : {
    status : Text;
    currentRound : Nat;
    totalRounds : Nat;
    participants : [Address];
    winners : [Address];
    seeds : [(Address, Nat)];
  }) : Text {
    var json = "{";
    json := json # "\"status\":\"" # state.status # "\",";
    json := json # "\"currentRound\":" # Nat.toText(state.currentRound) # ",";
    json := json # "\"totalRounds\":" # Nat.toText(state.totalRounds) # ",";
    
    // Participants array
    json := json # "\"participants\":[";
    var first = true;
    for (participant in state.participants.vals()) {
      if (not first) { json := json # "," };
      json := json # "\"" # participant # "\"";
      first := false;
    };
    json := json # "],";
    
    // Winners array
    json := json # "\"winners\":[";
    first := true;
    for (winner in state.winners.vals()) {
      if (not first) { json := json # "," };
      json := json # "\"" # winner # "\"";
      first := false;
    };
    json := json # "],";
    
    // Seeds array
    json := json # "\"seeds\":[";
    first := true;
    for (seed in state.seeds.vals()) {
      if (not first) { json := json # "," };
      json := json # "{\"player\":\"" # seed.0 # "\",\"seed\":" # Nat.toText(seed.1) # "}";
      first := false;
    };
    json := json # "]";
    
    json # "}"
  };

  // Enhanced bracket generation with seeding and byes
  public func generateTournamentBracket(id : TournamentId, seeding : ?[(Address, Nat)]) : async Bool {
    let parts = switch (tournamentParticipants.get(id)) { case (?xs) xs; case null [] };
    if (parts.size() < 2) { return false };
    
    // Create seeded participant list if seeding provided
    var seededParticipants : [Address] = [];
    var seedMapping : [(Address, Nat)] = [];
    
    switch (seeding) {
      case (?seeds) {
        // Sort by seed (lower seed number = higher rank)
        let sortedSeeds = Array.sort<(Address, Nat)>(seeds, func(a, b) { if (a.1 < b.1) { #less } else if (a.1 > b.1) { #greater } else { #equal } });
        seedMapping := sortedSeeds;
        
        for (seed in sortedSeeds.vals()) {
          seededParticipants := Array.append<Address>(seededParticipants, [seed.0]);
        };
        // Add any unseeded participants at the end
        for (part in parts.vals()) {
          var found = false;
          for (seed in sortedSeeds.vals()) {
            if (seed.0 == part) { found := true; }
          };
          if (not found) {
            seededParticipants := Array.append<Address>(seededParticipants, [part]);
          };
        };
      };
      case null {
        seededParticipants := parts;
        // Assign default seeds based on registration order
        for (i in Iter.range(0, parts.size() - 1)) {
          seedMapping := Array.append<(Address, Nat)>(seedMapping, [(parts[i], i + 1)]);
        };
      };
    };
    
    // Store seed mapping for future reference
    tournamentBracketSeeds.put(id, seedMapping);
    
    // Calculate bracket size (next power of 2)
    var bracketSize = 1;
    while (bracketSize < seededParticipants.size()) {
      bracketSize := bracketSize * 2;
    };
    
    // Calculate number of byes needed
    let byesNeeded = bracketSize - seededParticipants.size();
    
    // Create bracket positions with enhanced tracking
    var bracketPositions : [(Address, ?ChallengeId, ?Address)] = [];
    var progressionMapping : [(Nat, Nat, Nat)] = []; // (round, position, nextRoundPosition)
    
    // Place seeded participants strategically to avoid early matchups
    let positions = calculateBracketPositions(seededParticipants.size(), bracketSize);
    
    for (pos in positions.vals()) {
      if (pos < seededParticipants.size()) {
        bracketPositions := Array.append<(Address, ?ChallengeId, ?Address)>(bracketPositions, [(seededParticipants[pos], null, null)]);
      } else {
        bracketPositions := Array.append<(Address, ?ChallengeId, ?Address)>(bracketPositions, [("", null, null)]); // Placeholder for bye
      };
    };
    
    // Calculate progression mapping for bracket visualization
    let totalRounds = if (bracketSize > 1) {
      var rounds = 0;
      var players = bracketSize;
      while (players > 1) {
        players := players / 2 + (players % 2);
        rounds := rounds + 1;
      };
      rounds
    } else { 0 };
    
    for (round in Iter.range(0, totalRounds - 2)) {
      let positionsInRound = bracketSize / (2 ** round);
      let nextRoundPositions = positionsInRound / 2;
      for (pos in Iter.range(0, positionsInRound - 1)) {
        let nextRoundPos = pos / 2;
        progressionMapping := Array.append<(Nat, Nat, Nat)>(progressionMapping, [(round, pos, nextRoundPos)]);
      };
    };
    
    tournamentBracket.put(id, seededParticipants);
    tournamentBracketPositions.put(id, bracketPositions);
    tournamentBracketProgression.put(id, progressionMapping);
    true
  };

  // Calculate optimal bracket positions to avoid early seed matchups
  func calculateBracketPositions(participantCount : Nat, bracketSize : Nat) : [Nat] {
    var positions : [Nat] = [];
    
    if (participantCount <= 2) {
      return Array.tabulate<Nat>(participantCount, func(i) { i });
    };
    
    // Use standard tournament seeding algorithm
    // Place highest seeds at positions that won't meet until later rounds
    let halfSize = bracketSize / 2;
    
    // Place seeds 1 and 2 at opposite ends
    if (participantCount >= 1) { positions := Array.append<Nat>(positions, [0]) };
    if (participantCount >= 2) { positions := Array.append<Nat>(positions, [halfSize]) };
    
    // Place remaining seeds using recursive pattern
    var remainingPositions = calculateBracketPositions(participantCount - 2, halfSize);
    for (pos in remainingPositions.vals()) {
      if (pos < halfSize - 1) {
        positions := Array.append<Nat>(positions, [pos + 1]);
        positions := Array.append<Nat>(positions, [halfSize + pos + 1]);
      };
    };
    
    // Trim to actual participant count
    Array.tabulate<Nat>(participantCount, func(i) { positions[i] })
  };

  // Get detailed bracket state for visualization
  public query func getTournamentBracketDetails(id : TournamentId) : async ?{
    status : Text;
    currentRound : Nat;
    totalRounds : Nat;
    participants : [Address];
    bracketPositions : [(Address, ?ChallengeId, ?Address)];
    matchesByRound : [[{
      challengeId : ChallengeId;
      player1 : Address;
      player2 : Address;
      winner : ?Address;
      status : Text;
    }]];
    winners : [Address];
  } {
    switch (tournaments.get(id)) {
      case null null;
      case (?t) {
        let participants = switch (tournamentParticipants.get(id)) { case (?xs) xs; case null [] };
        let winners = switch (tournamentWinners.get(id)) { case (?xs) xs; case null [] };
        let rounds = switch (tournamentRounds.get(id)) { case (?xs) xs; case null [] };
        let bracketPositions = switch (tournamentBracketPositions.get(id)) { case (?xs) xs; case null [] };
        
        // Build detailed matches by round
        var matchesByRound : [[{
          challengeId : ChallengeId;
          player1 : Address;
          player2 : Address;
          winner : ?Address;
          status : Text;
        }]] = [];
        
        for (roundMatches in rounds.vals()) {
          var roundDetails : [{
            challengeId : ChallengeId;
            player1 : Address;
            player2 : Address;
            winner : ?Address;
            status : Text;
          }] = [];
          
          for (challengeId in roundMatches.vals()) {
            switch (challenges.get(challengeId)) {
              case (?challenge) {
                let participants = switch (challengeParticipants.get(challengeId)) { case (?xs) xs; case null [] };
                let player1 = if (participants.size() > 0) { participants[0] } else { "" };
                let player2 = if (participants.size() > 1) { participants[1] } else { "" };
                
                // Check if there's a settlement for this challenge to determine winner
                let settlementWinner = switch (settlementsCh.get(challengeId)) {
                  case (?s) ?s.winner;
                  case null null;
                };
                
                roundDetails := Array.append(roundDetails, [{
                  challengeId = challengeId;
                  player1 = player1;
                  player2 = player2;
                  winner = settlementWinner;
                  status = if (settlementWinner != null) { "completed" } else { "pending" };
                }]);
              };
              case null {};
            };
          };
          
          matchesByRound := Array.append(matchesByRound, [roundDetails]);
        };
        
        ?{
          status = switch (t.status) {
            case (0) "cancelled";
            case (1) "open";
            case (2) "in_progress";
            case (3) "completed";
            case (_) "unknown";
          };
          currentRound = rounds.size();
          totalRounds = if (participants.size() > 1) { 
            var rounds = 0;
            var players = participants.size();
            while (players > 1) {
              players := players / 2 + (players % 2);
              rounds := rounds + 1;
            };
            rounds
          } else { 0 };
          participants = participants;
          bracketPositions = bracketPositions;
          matchesByRound = matchesByRound;
          winners = winners;
        }
      };
    }
  };

  type ChallengeInfo = {
    challengeType : Nat;
    status : Nat;
    creator : Address;
    opponent : Address;
    entryFee : Nat;
    totalPrizePool : Nat;
    createdAt : Nat64;
    currentParticipants : Nat;
    player1score : Nat;
    player2score : Nat;
    scoreReporter : Address;
    timeScored : Nat64;
    timeScoreConfirmed : Nat64;
    gameType : Text;
    metadata : Text;
    tournament : TournamentId;
    payToken : Text;
    contractBalance : Nat;
    expiresAt : Nat64; // Challenge expiration timestamp
    autoResolveThreshold : Nat64; // Time after expiration for auto-resolution (seconds)
    // ── New product fields (gamerholic_new) ──
    title : Text;
    console : Text;
    scheduledAt : Nat64; // 0 = unscheduled
    betable : Bool;
    marketId : Text;
    monitor : Address;
    creatorStream : Text;
    opponentStream : Text;
    scoreIsFinal : Bool;
    cancelRequester : Address; // "" = none pending
    cancelRequestedAt : Nat64;
    disputeVideo : Text;
    disputeReason : Text;
    disputeBy : Address;
  };

  type Gamer = { 
    wallet : Address; 
    username : Text; 
    avatarUrl : Text;
    baseRake : Nat; // Base rake percentage (8% default)
    totalGamesPlayed : Nat;
    totalTournamentsHosted : Nat;
    disputeWinRate : Nat; // Percentage * 100 (e.g., 750 = 75%)
    upvotes : Nat;
    penaltyMultiplier : Nat; // Current penalty multiplier (1 = no penalty)
    wins : Nat;
    losses : Nat;
    currentWinStreak : Nat;
    currentLossStreak : Nat;
    longestWinStreak : Nat;
    longestLossStreak : Nat;
    gameRecords : [(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })]; // Per-game records
    // Earnings tracking
    totalHeadsUpEarnings : Nat; // Total earnings from heads-up challenges
    totalHeadsUpLosses : Nat; // Total losses from heads-up challenges (entry fees paid)
    totalTournamentEarnings : Nat; // Total earnings from tournaments
    totalTournamentLosses : Nat; // Total losses from tournaments (entry fees paid)
    tournamentWins : Nat; // Number of tournaments won
    tournamentLosses : Nat; // Number of tournaments lost
    // Per-token earnings tracking
    earningsByToken : [(Text, { headsUpEarnings : Nat; headsUpLosses : Nat; tournamentEarnings : Nat; tournamentLosses : Nat })];
  };
  
  type ModeratorRole = {
    #BaseReferee;     // Can referee and make dispute decisions
    #VettedMod;       // Can create paid tournaments; after quota, create free tournaments
    #SuperMod;        // Can set daily min bet once/day; set ladder thresholds every 90 days
    #AdminMod;        // Merch admin; can assign other admin mods (assigned by deployer)
  };
  
  type Moderator = {
    wallet : Address;
    role : ModeratorRole;
    appointedAt : Nat64;
    gamesRefereed : Nat;
    disputesResolved : Nat;
    upvotesReceived : Nat;
    lastPromotion : Nat64;
  };
  
  type Ruleset = { id : Nat; title : Text; settings : Text; votes : Nat; official : Bool };
  type Penalty = { surchargeUntil : Nat64; multiplier : Nat };
  type Vote = { moderator : Address; winner : Address; weight : Nat };
  type DisputeStatus = {
    #Active;
    #Resolved; 
    #Cancelled;
  };
  
  type Dispute = {
    challengeId : ChallengeId;
    disputedBy : Address;
    disputedAt : Nat64;
    status : DisputeStatus;
    votes : [Vote];
    expiresAt : Nat64;
  };

  // Room types for group play challenges
  type RoomId = Text;
  
  type RoomInfo = {
    id : RoomId;
    name : Text;
    creator : Address;
    description : Text;
    gameTypes : [Text];
    console : Text;
    rules : Text;
    imageUrl : Text;
    members : [Address];
    memberCount : Nat;
    createdAt : Nat64;
    isActive : Bool;
  };
  
  type RoomChallengeInfo = {
    id : ChallengeId;
    roomId : RoomId;
    creator : Address;
    roomCreator : Address;
    gameType : Text;
    console : Text;
    maxPlayers : Nat;
    entryFee : Nat;
    payToken : Text;
    rules : Text;
    participants : [Address];
    participantCount : Nat;
    status : Nat;
    startedAt : Nat64;
    completedAt : Nat64;
    winner : Address;
    prizePool : Nat;
    createdAt : Nat64;
    payoutTxId : Text;
    payoutAmount : Nat;
    platformFeeAmount : Nat;
    roomHostFeeAmount : Nat;
    treasuryAmount : Nat;
    payoutTimestamp : Nat64;
  };
  
  // Room player statistics - tracks performance per room
  type RoomPlayerStats = {
    roomId : RoomId;
    player : Address;
    gamesPlayed : Nat;
    wins : Nat;
    losses : Nat;
    totalEarnings : Nat;  // Net winnings (won - lost)
    totalEntryFees : Nat; // Total entry fees paid
    totalPayouts : Nat;   // Total payouts received
    createdAt : Nat64;
    lastPlayed : Nat64;
  };
  
  // Global room leaderboard entry
  type RoomLeaderboardEntry = {
    player : Address;
    totalRooms : Nat;           // Number of rooms player is/was in
    totalGamesPlayed : Nat;
    totalWins : Nat;
    totalLosses : Nat;
    totalEarnings : Nat;
    winRate : Nat;              // Percentage (0-100)
    lastActive : Nat64;
  };

  type Settlement = {
    pot : Nat;
    rakePercent : Nat;
    rake : Nat;
    winner : Address;
    claimed : Bool;
  };

  // Policy — scalars are auto-stable in this persistent actor (survive upgrades) so
  // fee policy cannot silently reset to defaults after a canister upgrade.
  /// Legacy tournament platform rake % (0–100). Kept in sync with tournamentPlatformFeeBps / 100.
  var platformFeeRate : Nat = 5;
  /// Heads-up (1v1 challenge) platform fee in bps of pot. Admin-set. Default 1000 = 10%.
  var headsUpPlatformFeeBps : Nat = 1000;
  /// Tournament / room host-path platform fee in bps of pot. Admin-set. Default 500 = 5%.
  var tournamentPlatformFeeBps : Nat = 500;
  /// Arcade platform fee in basis points of each paid play fee (admin-set). Default 150 = 1.5%.
  /// Bps (not whole %) so fractional cuts like 1.5% are expressible on small play fees.
  var arcadePlatformFeeBps : Nat = 150;
  /// Flat ICP fee (e8s) to submit a cabinet for community testing. Admin-set. Default 0.01 ICP.
  var arcadeSubmitFeeE8s : Nat = 1_000_000;
  /// Paid arcade insert price in USD micros (1_000_000 = $1.00). Default 250_000 = $0.25.
  /// The ICP amount is derived from this and `arcadeIcpUsdMicros` so the insert stays a
  /// quarter of a dollar while ICP moves; the client never supplies the amount.
  var arcadeInsertUsdMicros : Nat = 250_000;
  /// ICP/USD reference rate in micros (USD per 1 ICP). Default 5_000_000 = $5.00/ICP.
  /// Admin-set (refreshed from a price source). 0 pauses paid inserts.
  var arcadeIcpUsdMicros : Nat = 5_000_000;
  /// CBL player collection: Dexsta Lead Label name (or numeric id as text) whose
  /// XFTs are the playable ballers. Empty = demo mode (CPU-only, demo players).
  var cblPlayerLabel : Text = "";
  /// Dexsta XFT id whose bag receives 50% of platform fees when > 0. Admin-only. 0 = all to platform wallet.
  var platformXftId : Nat = 0;
  /// Cached bag principal for platformXftId (resolved via Dexsta bag_factory). null when xft id is 0 or unresolved.
  var platformBagPrincipal : ?Principal = null;
  /// gameId → submitter principal (idempotent debit if save retries after success)
  transient var arcadeSubmitPaid = HashMap.HashMap<Text, Principal>(64, Text.equal, Text.hash);
  var minimumEntryFee : Nat = 0;
  var feeRecipient : Address = "";

  var settlementIdCounter : Nat = 0;
  /// Monotonic suffix for challenge ids. `Time.now()` is constant inside one
  /// message, so creating several fixtures in a round (tournament pairings)
  /// otherwise produced the same id and silently overwrote earlier challenges.
  var challengeIdCounter : Nat = 0;

  // Admin flags as stable array (survives upgrades). HashMap is non-stable.
  var adminPrincipals : [Address] = [];
  /// Deploy / recovery controller may grant/revoke admins when locked out.
  /// Matches dfx identity used for mainnet deploys (gh_backend controller).
  private let adminRecoveryPrincipal : Principal = Principal.fromText(
    "2lfkw-3ji4l-77nxm-xmgh2-eugyo-q7r5w-vk7hq-5pmwc-yho5r-rcldv-cae"
  );

  // Games & Rules
  transient var games = HashMap.HashMap<Text, Bool>(256, Text.equal, Text.hash);
  transient var officialGames = HashMap.HashMap<Text, Bool>(128, Text.equal, Text.hash);
  transient var gameMetadata = HashMap.HashMap<Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 }>(256, Text.equal, Text.hash);
  transient var gameModerators = HashMap.HashMap<Text, [Address]>(256, Text.equal, Text.hash);
  transient var rulesByGame = HashMap.HashMap<Text, [Ruleset]>(256, Text.equal, Text.hash);
  transient var minBetByGame = HashMap.HashMap<Text, Nat>(128, Text.equal, Text.hash);
  transient var lastMinBetUpdate = HashMap.HashMap<Text, Nat64>(128, Text.equal, Text.hash);

  // Moderators
  transient var moderators = HashMap.HashMap<Address, Moderator>(256, Text.equal, Text.hash);

  // Gamers
  transient var gamers = HashMap.HashMap<Address, Gamer>(1024, Text.equal, Text.hash);
  // Gamer extended profile metadata (JSON text)
  transient var gamerProfileMeta = HashMap.HashMap<Address, Text>(1024, Text.equal, Text.hash);

  // Disputes
  transient var disputes = HashMap.HashMap<ChallengeId, Dispute>(512, Text.equal, Text.hash);
  transient var penalties = HashMap.HashMap<Address, Penalty>(512, Text.equal, Text.hash);

  // Tournaments
  transient var tournaments = HashMap.HashMap<TournamentId, TournamentInfo>(256, Text.equal, Text.hash);
  transient var tournamentParticipants = HashMap.HashMap<TournamentId, [Address]>(256, Text.equal, Text.hash);
  transient var tournamentActives = HashMap.HashMap<TournamentId, [Address]>(256, Text.equal, Text.hash);
  transient var tournamentHosts = HashMap.HashMap<TournamentId, Address>(256, Text.equal, Text.hash);
  transient var tournamentBracket = HashMap.HashMap<TournamentId, [Address]>(256, Text.equal, Text.hash);
  transient var tournamentWinners = HashMap.HashMap<TournamentId, [Address]>(256, Text.equal, Text.hash);
  transient var tournamentChildEscrows = HashMap.HashMap<TournamentId, [ChallengeId]>(256, Text.equal, Text.hash);
  
  // Tournament audit and refund tracking
  transient var tournamentRefunds = HashMap.HashMap<TournamentId, [TournamentRefundLog]>(256, Text.equal, Text.hash);
  transient var moderatorActions = HashMap.HashMap<TournamentId, [ModeratorActionLog]>(256, Text.equal, Text.hash);

  // Team functionality data structures
  transient var teams = HashMap.HashMap<TeamId, TeamInfo>(256, Text.equal, Text.hash);
  transient var teamMembers = HashMap.HashMap<TeamId, [Address]>(256, Text.equal, Text.hash);
  /** Team prize split: member → bps of team pool (must total 10000 when claiming) */
  transient var teamWinSplits = HashMap.HashMap<TeamId, [TeamMemberSplit]>(256, Text.equal, Text.hash);
  transient var teamInvitations = HashMap.HashMap<Address, [TeamInvitation]>(256, Text.equal, Text.hash); // invitee -> invitations
  transient var playerTeams = HashMap.HashMap<Address, TeamId>(256, Text.equal, Text.hash); // player -> team
  transient var teamTournaments = HashMap.HashMap<TeamId, [TournamentId]>(256, Text.equal, Text.hash); // team -> tournaments participated
  /** Winning team recorded at claim time for team-entry tournaments */
  transient var tournamentWinningTeam = HashMap.HashMap<TournamentId, TeamId>(128, Text.equal, Text.hash);

  // Challenges
  transient var challenges = HashMap.HashMap<ChallengeId, ChallengeInfo>(1024, Text.equal, Text.hash);
  transient var challengeParticipants = HashMap.HashMap<ChallengeId, [Address]>(1024, Text.equal, Text.hash);

  /// entityId (tournament or challenge) → betable market settled flag (claim gate).
  /// Auto-stable array-backed so claim gates survive upgrades (a resolved market's flag
  /// must never reset to "blocked" or, worse, to "unblocked" after an upgrade).
  var betableSettledFlags : [(Text, Bool)] = [];

  private func betableSettledGet(entityId : Text) : ?Bool {
    for ((k, v) in betableSettledFlags.vals()) {
      if (k == entityId) { return ?v };
    };
    null
  };

  private func betableSettledPut(entityId : Text, v : Bool) {
    var out : [(Text, Bool)] = [];
    var found = false;
    for ((k, oldV) in betableSettledFlags.vals()) {
      if (k == entityId) {
        found := true;
        out := Array.append(out, [(entityId, v)]);
      } else {
        out := Array.append(out, [(k, oldV)]);
      };
    };
    if (not found) {
      out := Array.append(out, [(entityId, v)]);
    };
    betableSettledFlags := out;
  };

  private func betableSettledDelete(entityId : Text) {
    var out : [(Text, Bool)] = [];
    for ((k, v) in betableSettledFlags.vals()) {
      if (k != entityId) {
        out := Array.append(out, [(k, v)]);
      };
    };
    betableSettledFlags := out;
  };

  // ── Payout authorization registries (security hardening) ────────────────
  // Native-ICP payouts move real e8s out of escrow subaccounts. Every payout is
  // authorized against principals captured from msg.caller at the time a user
  // created / joined / funded an entity (never from client-supplied address
  // strings, which may be usernames). Key conventions:
  //   "chal:" <challengeId>   → funders of a heads-up challenge escrow
  //   "tour:" <tournamentId>  → funders of a tournament escrow
  //   "room:" <roomId>        → funders of a room escrow (room subaccount)
  // Registries are AUTO-STABLE list-backed in this persistent actor and accessed only
  // through the payout-authorization helpers below, so winner validation, refunds and
  // host-cut payees survive canister upgrades.
  var escrowFundersList : [(Text, [Principal])] = [];
  /// Principals that joined a tournament (captured at joinTournament, msg.caller).
  var tournamentJoinedList : [(Text, [Principal])] = [];
  /// Host principal captured at tournament create (msg.caller). Authoritative host-cut payee.
  var tournamentCreatorList : [(Text, Principal)] = [];
  /// Player principals captured at heads-up create/join (msg.caller). Seat → principal
  /// so the winner (higher score side) is provable on-chain.
  var challengeCreatorList : [(Text, Principal)] = [];
  var challengeOpponentList : [(Text, Principal)] = [];
  /// Room host principal captured at room create (msg.caller). Authoritative room host-cut payee.
  var roomCreatorList : [(Text, Principal)] = [];
  /// Room-challenge seat principals (user Address → principal who joined with that seat).
  var roomSeatList : [(Text, [(Address, Principal)])] = [];
  /// Team member principals (TeamId → member Address → principal at create/invite-accept).
  var teamMemberList : [(Text, [(Address, Principal)])] = [];

  // Rooms functionality data structures
  transient var rooms = HashMap.HashMap<RoomId, RoomInfo>(256, Text.equal, Text.hash);
  transient var roomChallenges = HashMap.HashMap<RoomId, [ChallengeId]>(256, Text.equal, Text.hash);
  transient var roomChallengeInfo = HashMap.HashMap<ChallengeId, RoomChallengeInfo>(256, Text.equal, Text.hash);
  
  // Room player statistics storage
  transient var roomPlayerStats = HashMap.HashMap<Text, RoomPlayerStats>(1024, Text.equal, Text.hash); // "roomId:player" -> stats
  transient var playerRoomStats = HashMap.HashMap<Address, [RoomId]>(256, Text.equal, Text.hash); // player -> list of rooms they've played in
  transient var roomLeaderboard = HashMap.HashMap<Address, RoomLeaderboardEntry>(256, Text.equal, Text.hash); // player -> global leaderboard entry

  // Immutable Treasury Pattern - Track fund movements through ledger rather than state
  type TreasuryTransaction = {
    id : Text;
    timestamp : Nat64;
    transactionType : {
      #Deposit; #Withdrawal; #RakeCollection; #PrizeDistribution; #PlatformFee; #TreasuryAllocation;
    };
    tokenType : Text;
    amount : Nat;
    fromAddress : ?Text;
    toAddress : ?Text;
    challengeId : ?ChallengeId;
    tournamentId : ?TournamentId;
    description : Text;
  };
  
  // Treasury transaction history (immutable ledger)
  transient var treasuryTransactions = HashMap.HashMap<Text, TreasuryTransaction>(1024, Text.equal, Text.hash);
  transient var treasuryTransactionList = Buffer.Buffer<TreasuryTransaction>(1024);

  // Tournament refund and moderator action logs for audit trail
  type TournamentRefundLog = {
    tournamentId : TournamentId;
    moderator : Address;
    refundAmount : Nat;
    refundToken : Text;
    refundReason : Text;
    timestamp : Nat64;
    participantsRefunded : [Address];
    totalRefunded : Nat;
  };

  type ModeratorActionLog = {
    tournamentId : TournamentId;
    moderator : Address;
    actionType : {
      #Cancel; #Disqualify; #Refund; #ExtendDeadline; #ForceAdvance;
    };
    actionReason : Text;
    timestamp : Nat64;
    affectedPlayers : [Address];
    metadata : Text;
  };

  // Ledger integration
  type HttpRequest = {
    url : Text;
    method : Text;
    headers : [(Text, Text)];
    body : Blob;
  };

  type HttpResponse = {
    status_code : Nat16;
    headers : [(Text, Text)];
    body : [Nat8];
    upgrade : ?Bool;
    streaming_strategy : ?{
      #Callback : {
        callback : shared query () -> async {
          #Chunk : { body : [Nat8]; token : ?() };
          #LastChunk : { body : [Nat8] };
        };
        token : ?();
      };
    };
  };

  // Supported token types with their ledger canister IDs
  type TokenInfo = {
    name: Text;
    symbol: Text;
    decimals: Nat8;
    ledger: Principal;
    fee: Nat;
  };
  
  transient var supportedTokens = HashMap.HashMap<Text, TokenInfo>(10, Text.equal, Text.hash);
  
  // Initialize supported tokens
  // WICP (Wrapped ICP) as PRIMARY currency - ICRC-2 approve + pull model
  transient let wicpLedgerPrincipal = Principal.fromText("5xnja-6aaaa-aaaan-qad4a-cai"); // WICP mainnet
  var icpLedgerPrincipal = Principal.fromText("ryjl3-tyaaa-aaaaa-aaaba-cai"); // Native ICP (legacy support)
  transient let ckBTCLedger = Principal.fromText("mxzaz-hqaaa-aaaar-qaada-cai"); // ckBTC ledger
  transient let ckETHLedger = Principal.fromText("ss2fx-dyaaa-aaaar-qacoq-cai"); // ckETH ledger
  transient let xtcLedger = Principal.fromText("aanaa-xaaaa-aaaah-aaeiq-cai"); // XTC ledger
  
  // WICP is now the primary token for all operations
  supportedTokens.put("WICP", { name = "Wrapped ICP"; symbol = "WICP"; decimals = 8; ledger = wicpLedgerPrincipal; fee = 10_000 });
  supportedTokens.put("ICP", { name = "Internet Computer"; symbol = "ICP"; decimals = 8; ledger = icpLedgerPrincipal; fee = 10_000 });
  supportedTokens.put("ckBTC", { name = "Chain-key Bitcoin"; symbol = "ckBTC"; decimals = 8; ledger = ckBTCLedger; fee = 10 });
  supportedTokens.put("ckETH", { name = "Chain-key Ethereum"; symbol = "ckETH"; decimals = 18; ledger = ckETHLedger; fee = 2_000_000_000_000 });
  supportedTokens.put("XTC", { name = "Cycles"; symbol = "XTC"; decimals = 12; ledger = xtcLedger; fee = 1_000_000_000_000 });
  
  
  transient let icrcLedgers = HashMap.HashMap<Text, actor {
    icrc1_balance_of: query { owner: Principal; subaccount: ?[Nat8] } -> async Nat;
    icrc1_transfer: shared { from_subaccount: ?[Nat8]; to: { owner: Principal; subaccount: ?[Nat8] }; amount: Nat; fee: ?Nat; memo: ?Blob; created_at_time: ?Nat64 } -> async { Ok: Nat; Err: Text };
    icrc2_transfer_from: shared {
      from: { owner: Principal; subaccount: ?[Nat8] };
      to: { owner: Principal; subaccount: ?[Nat8] };
      amount: Nat;
      fee: ?Nat;
      memo: ?Blob;
      created_at_time: ?Nat64;
      spender_subaccount: ?[Nat8]
    } -> async { Ok: Nat; Err: Text };
  }>(10, Text.equal, Text.hash);

  func ensureIcrcLedgerActor(tokenId : Text) {
    switch (icrcLedgers.get(tokenId)) {
      case (?a) { };
      case null {
        switch (supportedTokens.get(tokenId)) {
          case (?info) {
            let a = actor (Principal.toText(info.ledger)) : actor {
              icrc1_balance_of: query { owner: Principal; subaccount: ?[Nat8] } -> async Nat;
              icrc1_transfer: shared { from_subaccount: ?[Nat8]; to: { owner: Principal; subaccount: ?[Nat8] }; amount: Nat; fee: ?Nat; memo: ?Blob; created_at_time: ?Nat64 } -> async { Ok: Nat; Err: Text };
              icrc2_transfer_from: shared {
                from: { owner: Principal; subaccount: ?[Nat8] };
                to: { owner: Principal; subaccount: ?[Nat8] };
                amount: Nat;
                fee: ?Nat;
                memo: ?Blob;
                created_at_time: ?Nat64;
                spender_subaccount: ?[Nat8]
              } -> async { Ok: Nat; Err: Text };
            };
            icrcLedgers.put(tokenId, a);
          };
          case null { };
        };
      };
    };
  };

  func icpLedgerActor() : actor {
    account_balance: query { account: [Nat8] } -> async { e8s: Nat64 };
    transfer: shared { to: [Nat8]; amount: { e8s: Nat64 }; fee: { e8s: Nat64 }; memo: Nat64; from_subaccount: ?[Nat8]; created_at_time: ?Nat64 } -> async { Ok: Nat64; Err: { error_type: Text; } };
  } {
    actor (Principal.toText(icpLedgerPrincipal)) : actor {
      account_balance: query { account: [Nat8] } -> async { e8s: Nat64 };
      transfer: shared { to: [Nat8]; amount: { e8s: Nat64 }; fee: { e8s: Nat64 }; memo: Nat64; from_subaccount: ?[Nat8]; created_at_time: ?Nat64 } -> async { Ok: Nat64; Err: { error_type: Text; } };
    }
  };
  
  /// Official ICRC-1 transfer error (matches mainnet ICP ledger ryjl3-…).
  /// Must NOT be typed as `#Err: Text` — that candid-mismatches the ledger and traps.
  type Icrc1TransferError = {
    #BadFee : { expected_fee : Nat };
    #BadBurn : { min_burn_amount : Nat };
    #InsufficientFunds : { balance : Nat };
    #TooOld;
    #CreatedInFuture : { ledger_time : Nat64 };
    #Duplicate : { duplicate_of : Nat };
    #TemporarilyUnavailable;
    #GenericError : { error_code : Nat; message : Text };
  };

  type Icrc1TransferResult = { #Ok : Nat; #Err : Icrc1TransferError };

  func icrc1TransferErrorText(e : Icrc1TransferError) : Text {
    switch (e) {
      case (#BadFee({ expected_fee })) {
        "BadFee expected_fee=" # Nat.toText(expected_fee)
      };
      case (#BadBurn({ min_burn_amount })) {
        "BadBurn min=" # Nat.toText(min_burn_amount)
      };
      case (#InsufficientFunds({ balance })) {
        "InsufficientFunds balance_e8s=" # Nat.toText(balance)
      };
      case (#TooOld) { "TooOld" };
      case (#CreatedInFuture(_)) { "CreatedInFuture" };
      case (#Duplicate({ duplicate_of })) {
        "Duplicate of=" # Nat.toText(duplicate_of)
      };
      case (#TemporarilyUnavailable) { "TemporarilyUnavailable" };
      case (#GenericError({ error_code; message })) {
        "GenericError " # Nat.toText(error_code) # ": " # message
      };
    }
  };

  // ICRC-1 ledger actor for native ICP with subaccounts
  // Mainnet: ryjl3-tyaaa-aaaaa-aaaba-cai (Internet Computer Protocol ledger)
  func icrc1LedgerActor() : actor {
    icrc1_balance_of: query { owner: Principal; subaccount: ?Blob } -> async Nat;
    icrc1_transfer: shared {
      from_subaccount: ?Blob;
      to: { owner: Principal; subaccount: ?Blob };
      amount: Nat;
      fee: ?Nat;
      memo: ?Blob;
      created_at_time: ?Nat64;
    } -> async Icrc1TransferResult;
  } {
    actor (Principal.toText(icpLedgerPrincipal)) : actor {
      icrc1_balance_of: query { owner: Principal; subaccount: ?Blob } -> async Nat;
      icrc1_transfer: shared {
        from_subaccount: ?Blob;
        to: { owner: Principal; subaccount: ?Blob };
        amount: Nat;
        fee: ?Nat;
        memo: ?Blob;
        created_at_time: ?Nat64;
      } -> async Icrc1TransferResult;
    }
  };

  public query func getIcpLedgerPrincipal() : async Principal {
    icpLedgerPrincipal
  };

  public shared({ caller }) func setIcpLedgerPrincipal(p : Principal) : async Bool {
    if (not isAdminCaller(caller)) { return false };
    icpLedgerPrincipal := p;
    supportedTokens.put("ICP", { name = "Internet Computer"; symbol = "ICP"; decimals = 8; ledger = p; fee = 10_000 });
    true
  };

  // Set WICP ledger principal (primary currency)
  public shared({ caller }) func setWicpLedgerPrincipal(p : Principal) : async Bool {
    if (not isAdminCaller(caller)) { return false };
    supportedTokens.put("WICP", { name = "Wrapped ICP"; symbol = "WICP"; decimals = 8; ledger = p; fee = 10_000 });
    true
  };

  // ============================================================================
  // NATIVE ICP SUBACCOUNT SYSTEM
  // ============================================================================
  
  // Subaccount helper functions for native ICP transfers
  // Each user gets a deterministic subaccount derived from their principal
  // Each challenge/tournament/room gets a unique subaccount derived from its ID
  
  // Derive 32-byte subaccount from principal (for user deposits)
  private func subaccountForPrincipal(p : Principal) : Blob {
    let pb = Blob.toArray(Principal.toBlob(p));
    let out = Array.tabulate<Nat8>(32, func(i) {
      if (i < pb.size()) { pb[i] } else { 0 }
    });
    Blob.fromArray(out)
  };
  
  // Derive subaccount from challenge ID (for heads-up challenge prize pools)
  private func subaccountForChallenge(challengeId : Text) : Blob {
    let arr = Blob.toArray(Text.encodeUtf8(challengeId));
    let out = Array.tabulate<Nat8>(32, func(i) {
      if (i < arr.size()) { arr[i] } else { 0 }
    });
    Blob.fromArray(out)
  };
  
  // Derive subaccount from tournament ID (for tournament prize pools)
  private func subaccountForTournament(tournamentId : Text) : Blob {
    let arr = Blob.toArray(Text.encodeUtf8(tournamentId));
    let out = Array.tabulate<Nat8>(32, func(i) {
      if (i < arr.size()) { arr[i] } else { 0 }
    });
    Blob.fromArray(out)
  };
  
  // Derive subaccount from room ID (for room prize pools)
  private func subaccountForRoom(roomId : Text) : Blob {
    let arr = Blob.toArray(Text.encodeUtf8(roomId));
    let out = Array.tabulate<Nat8>(32, func(i) {
      if (i < arr.size()) { arr[i] } else { 0 }
    });
    Blob.fromArray(out)
  };
  
  /// Platform fee destination principal (admin-settable payout wallet). Persists across upgrades.
  var platformFeePrincipal : Principal = Principal.fromText("73r5a-ogh4g-oidfj-v4yxg-kwjpb-jooaj-lsv3l-uv2pe-a6ffk-moasu-eae");
  /// Dexsta mainnet XFT contract + bag factory (for platform fee bag split).
  private let dexstaXftContract : Principal = Principal.fromText("nj5wo-siaaa-aaaaf-qc3mq-cai");
  private let dexstaBagFactory : Principal = Principal.fromText("e6rzi-7yaaa-aaaab-qc6za-cai");

  type DexstaBagFactory = actor {
    getBag : shared query (Nat, Principal) -> async ?Principal;
  };

  // Derive subaccount for community vault (treasury)
  private func subaccountForTreasury() : Blob {
    let arr = Blob.toArray(Text.encodeUtf8("community_vault"));
    let out = Array.tabulate<Nat8>(32, func(i) {
      if (i < arr.size()) { arr[i] } else { 0 }
    });
    Blob.fromArray(out)
  };
  
  // ============================================================================
  // PUBLIC API: DEPOSIT ADDRESS GENERATION & BALANCE QUERIES
  // ============================================================================
  
  // Get user's deposit subaccount (for frontend to derive account ID)
  public query func getUserDepositSubaccount(caller : Principal) : async Blob {
    return subaccountForPrincipal(caller);
  };
  
  // Get challenge subaccount (for prize pool deposits)
  public query func getChallengeSubaccount(challengeId : Text) : async Blob {
    return subaccountForChallenge(challengeId);
  };
  
  // Get tournament subaccount (for prize pool deposits)
  public query func getTournamentSubaccount(tournamentId : Text) : async Blob {
    return subaccountForTournament(tournamentId);
  };
  
  // Get room subaccount (for prize pool deposits)
  public query func getRoomSubaccount(roomId : Text) : async Blob {
    return subaccountForRoom(roomId);
  };
  
  // Get user's ICP balance from their deposit subaccount
  public shared func getUserICPBalance(caller : Principal) : async Nat {
    let ledger = icrc1LedgerActor();
    let sub = subaccountForPrincipal(caller);
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?sub;
    });
    return balance;
  };
  
  // Caller-scoped wallet helpers. Deposits are ICRC-1 accounts at the
  // backend principal with the user's deterministic subaccount; the client
  // derives the legacy account-id for display/QR, never the canister.
  public query({ caller }) func getMyDepositAccount() : async {
    owner : Principal;
    subaccount : Blob;
  } {
    {
      owner = Principal.fromActor(Gamerholic);
      subaccount = subaccountForPrincipal(caller);
    }
  };

  public shared({ caller }) func getMyICPBalance() : async Nat {
    let ledger = icrc1LedgerActor();
    let sub = subaccountForPrincipal(caller);
    await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?sub;
    })
  };

  // Get challenge prize pool balance (entry fees + additional contributions)
  public shared func getChallengePrizePool(challengeId : Text) : async Nat {
    let ledger = icrc1LedgerActor();
    let sub = subaccountForChallenge(challengeId);
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?sub;
    });
    return balance;
  };
  
  // Get tournament prize pool balance (entry fees + additional contributions)
  public shared func getTournamentPrizePool(tournamentId : Text) : async Nat {
    let ledger = icrc1LedgerActor();
    let sub = subaccountForTournament(tournamentId);
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?sub;
    });
    return balance;
  };
  
  // Get room prize pool balance (entry fees + additional contributions)
  public shared func getRoomPrizePool(roomId : Text) : async Nat {
    let ledger = icrc1LedgerActor();
    let sub = subaccountForRoom(roomId);
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?sub;
    });
    return balance;
  };
  
  // Withdraw ICP from user's deposit subaccount to their principal
  public shared({ caller }) func withdrawICP(amount : Nat, toPrincipal : Principal) : async { ok : Bool; err : Text } {
    // Validate destination looks like a principal (must contain dashes)
    let destText = Principal.toText(toPrincipal);
    if (not Text.contains(destText, #text "-")) {
      return { ok = false; err = "Invalid destination. Please enter a principal ID (e.g., abcde-xyz...)" };
    };
    
    let ledger = icrc1LedgerActor();
    let sub = subaccountForPrincipal(caller);
    
    // Check user's balance
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?sub;
    });
    
    let fee : Nat = 10_000; // ICP transfer fee
    
    if (amount > balance) {
      return { ok = false; err = "Insufficient balance" };
    };
    
    if (amount <= fee) {
      return { ok = false; err = "Amount must exceed transfer fee (0.0001 ICP)" };
    };
    
    // Transfer from user's subaccount to destination principal
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?sub;
      to = { owner = toPrincipal; subaccount = null };
      amount = amount - fee;
      fee = ?fee;
      memo = null;
      created_at_time = null;
    });
    
    switch (result) {
      case (#Ok(_)) {
        return { ok = true; err = "" };
      };
      case (#Err(e)) {
        return { ok = false; err = "Transfer failed: " # icrc1TransferErrorText(e) };
      };
    };
  };
  
  // ============================================================================
  // PAYOUT AUTHORIZATION HELPERS
  // ============================================================================

  private func escrowFundersOf(key : Text) : [Principal] {
    for ((k, xs) in escrowFundersList.vals()) {
      if (k == key) { return xs };
    };
    []
  };

  private func escrowFundersSet(key : Text, xs : [Principal]) {
    var out : [(Text, [Principal])] = [];
    var found = false;
    for ((k, v) in escrowFundersList.vals()) {
      if (k == key) {
        found := true;
        out := Array.append(out, [(key, xs)]);
      } else {
        out := Array.append(out, [(k, v)]);
      };
    };
    if (not found) { out := Array.append(out, [(key, xs)]) };
    escrowFundersList := out;
  };

  private func addUniquePrincipal(key : Text, p : Principal) {
    let cur = escrowFundersOf(key);
    var found = false;
    for (x in cur.vals()) { if (Principal.equal(x, p)) { found := true } };
    if (not found) {
      escrowFundersSet(key, Array.append(cur, [p]));
    };
  };

  private func hasPrincipalIn(key : Text, p : Principal) : Bool {
    for (x in escrowFundersOf(key).vals()) {
      if (Principal.equal(x, p)) { return true };
    };
    false
  };

  private func joinersOf(key : Text) : [Principal] {
    for ((k, xs) in tournamentJoinedList.vals()) {
      if (k == key) { return xs };
    };
    []
  };

  private func joinersSet(key : Text, xs : [Principal]) {
    var out : [(Text, [Principal])] = [];
    var found = false;
    for ((k, v) in tournamentJoinedList.vals()) {
      if (k == key) {
        found := true;
        out := Array.append(out, [(key, xs)]);
      } else {
        out := Array.append(out, [(k, v)]);
      };
    };
    if (not found) { out := Array.append(out, [(key, xs)]) };
    tournamentJoinedList := out;
  };

  private func addUniqueJoined(key : Text, p : Principal) {
    let cur = joinersOf(key);
    var found = false;
    for (x in cur.vals()) { if (Principal.equal(x, p)) { found := true } };
    if (not found) {
      joinersSet(key, Array.append(cur, [p]));
    };
  };

  private func hasJoined(key : Text, p : Principal) : Bool {
    for (x in joinersOf(key).vals()) {
      if (Principal.equal(x, p)) { return true };
    };
    false
  };

  private func seatsOf(key : Text) : [(Address, Principal)] {
    for ((k, xs) in roomSeatList.vals()) {
      if (k == key) { return xs };
    };
    []
  };

  private func seatsSet(key : Text, xs : [(Address, Principal)]) {
    var out : [(Text, [(Address, Principal)])] = [];
    var found = false;
    for ((k, v) in roomSeatList.vals()) {
      if (k == key) {
        found := true;
        out := Array.append(out, [(key, xs)]);
      } else {
        out := Array.append(out, [(k, v)]);
      };
    };
    if (not found) { out := Array.append(out, [(key, xs)]) };
    roomSeatList := out;
  };

  /// Record the principal that took a room seat (joinRoomChallenge, msg.caller).
  private func recordRoomSeat(challengeId : Text, user : Address, p : Principal) {
    let key = "rchal:" # challengeId;
    let cur = seatsOf(key);
    var updated = cur;
    var found = false;
    for (i in Iter.range(0, cur.size() - 1)) {
      if (cur[i].0 == user) {
        let next = Array.tabulate<(Address, Principal)>(cur.size(), func(j) {
          if (j == i) { (user, p) } else { cur[j] }
        });
        updated := next;
        found := true;
      };
    };
    if (not found) {
      updated := Array.append(cur, [(user, p)]);
    };
    seatsSet(key, updated);
  };

  /// Principal recorded for a room-challenge seat address ("" when unknown).
  private func roomSeatPrincipal(challengeId : Text, user : Address) : ?Principal {
    for ((addr, p) in seatsOf("rchal:" # challengeId).vals()) {
      if (addr == user) { return ?p };
    };
    null
  };

  private func singlePGet(list : [(Text, Principal)], key : Text) : ?Principal {
    for ((k, v) in list.vals()) {
      if (k == key) { return ?v };
    };
    null
  };

  private func singlePSetN(list : [(Text, Principal)], key : Text, p : Principal) : [(Text, Principal)] {
    var out : [(Text, Principal)] = [];
    var found = false;
    for ((k, v) in list.vals()) {
      if (k == key) {
        found := true;
        out := Array.append(out, [(key, p)]);
      } else {
        out := Array.append(out, [(k, v)]);
      };
    };
    if (not found) { out := Array.append(out, [(key, p)]) };
    out
  };


  private func tourCreatorGet(id : Text) : ?Principal { singlePGet(tournamentCreatorList, id) };
  private func tourCreatorPut(id : Text, p : Principal) { tournamentCreatorList := singlePSetN(tournamentCreatorList, id, p) };
  private func challengeCreatorGet(id : Text) : ?Principal { singlePGet(challengeCreatorList, id) };
  private func challengeCreatorPut(id : Text, p : Principal) { challengeCreatorList := singlePSetN(challengeCreatorList, id, p) };
  private func challengeOpponentGet(id : Text) : ?Principal { singlePGet(challengeOpponentList, id) };
  private func challengeOpponentPut(id : Text, p : Principal) { challengeOpponentList := singlePSetN(challengeOpponentList, id, p) };
  private func roomCreatorGet(id : Text) : ?Principal { singlePGet(roomCreatorList, id) };
  private func roomCreatorPut(id : Text, p : Principal) { roomCreatorList := singlePSetN(roomCreatorList, id, p) };

  private func isAdminCaller(caller : Principal) : Bool {
    hasAdminFlag(Principal.toText(caller))
  };

  /// Winner of a settled heads-up match by score side convention: player1 = creator, player2 = opponent.
  /// Returns "" when scores are equal (draw — no valid winner).
  private func scoreWinnerAddress(c : ChallengeInfo) : Address {
    if (c.player1score > c.player2score) { c.creator }
    else if (c.player2score > c.player1score) { c.opponent }
    else { "" }
  };

  /// Is `caller` one of the two heads-up participants (recorded principal or legacy
  /// principal-shaped address)?
  private func isChallengeParticipantCaller(c : ChallengeInfo, id : ChallengeId, caller : Principal) : Bool {
    let asCreator = switch (challengeCreatorGet(id)) {
      case (?cp) { Principal.equal(cp, caller) };
      case null { Principal.toText(caller) == c.creator };
    };
    if (asCreator) { return true };
    let asOpponent = switch (challengeOpponentGet(id)) {
      case (?op) { Principal.equal(op, caller) };
      case null { Principal.toText(caller) == c.opponent };
    };
    asOpponent
  };

  /// Is `caller` the recorded principal of the given seat (creator or opponent)?
  private func isSeatCaller(c : ChallengeInfo, id : ChallengeId, seat : Address, caller : Principal) : Bool {
    if (seat == c.creator) {
      switch (challengeCreatorGet(id)) {
        case (?cp) { Principal.equal(cp, caller) };
        case null { Principal.toText(caller) == c.creator };
      }
    } else if (seat == c.opponent) {
      switch (challengeOpponentGet(id)) {
        case (?op) { Principal.equal(op, caller) };
        case null { Principal.toText(caller) == c.opponent };
      }
    } else { false }
  };

  private func teamMembersOf(teamId : TeamId) : [(Address, Principal)] {
    for ((k, xs) in teamMemberList.vals()) {
      if (k == teamId) { return xs };
    };
    []
  };

  private func teamMembersSet(teamId : TeamId, xs : [(Address, Principal)]) {
    var out : [(Text, [(Address, Principal)])] = [];
    var found = false;
    for ((k, v) in teamMemberList.vals()) {
      if (k == teamId) {
        found := true;
        out := Array.append(out, [(teamId, xs)]);
      } else {
        out := Array.append(out, [(k, v)]);
      };
    };
    if (not found) { out := Array.append(out, [(teamId, xs)]) };
    teamMemberList := out;
  };

  /// Record/refresh a member's principal (create / invite accept).
  private func teamMemberPut(teamId : TeamId, member : Address, p : Principal) {
    let cur = teamMembersOf(teamId);
    var updated = cur;
    var found = false;
    for (i in Iter.range(0, cur.size() - 1)) {
      if (cur[i].0 == member) {
        let next = Array.tabulate<(Address, Principal)>(cur.size(), func(j) {
          if (j == i) { (member, p) } else { cur[j] }
        });
        updated := next;
        found := true;
      };
    };
    if (not found) {
      updated := Array.append(cur, [(member, p)]);
    };
    teamMembersSet(teamId, updated);
  };

  /// Principal of a team member — must have been recorded on-chain at create /
  /// invite accept. Members without a record (pre-deploy teams) require an
  /// admin-mediated payout via distributeTournamentPrizesNativeICP.
  private func teamMemberPrincipalOf(teamId : TeamId, member : Address) : ?Principal {
    for ((addr, p) in teamMembersOf(teamId).vals()) {
      if (addr == member) { return ?p };
    };
    null
  };

  // ============================================================================
  // NATIVE ICP ENTRY FEE DEBIT FUNCTIONS
  // ============================================================================
  
  // Debit challenge entry fee from user's deposit subaccount to challenge subaccount (escrow)
  public shared({ caller }) func debitChallengeEntryFeeNativeICP(challengeId : ChallengeId, amount : Nat) : async Bool {
    let ledger = icrc1LedgerActor();
    let userSub = subaccountForPrincipal(caller);
    let challengeSub = subaccountForChallenge(challengeId);
    
    // Check user's balance
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?userSub;
    });
    
    let fee : Nat = 10_000; // ICP transfer fee
    
    if (balance < amount + fee) {
      return false;
    };
    
    // Transfer from user's deposit subaccount to challenge subaccount (escrow)
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?userSub;
      to = { owner = Principal.fromActor(Gamerholic); subaccount = ?challengeSub };
      amount = amount;
      fee = ?fee;
      memo = ?ledgerMemo("Challenge entry: " # challengeId);
      created_at_time = null;
    });
    
    switch (result) {
      case (#Ok(_)) {
        // Mark challenge as funded + record the funding principal for payout authorization
        challengeFunding.put(challengeId, { 
          challengerFunded = true; 
          opponentFunded = switch (challengeFunding.get(challengeId)) { 
            case (?s) s.opponentFunded; 
            case null false 
          } 
        });
        addUniquePrincipal("chal:" # challengeId, caller);
        return true;
      };
      case (#Err(_)) {
        return false;
      };
    };
  };
  
  // Debit tournament entry fee from user's deposit subaccount to tournament subaccount (escrow)
  public shared({ caller }) func debitTournamentEntryFeeNativeICP(tournamentId : TournamentId, amount : Nat) : async Bool {
    let ledger = icrc1LedgerActor();
    let userSub = subaccountForPrincipal(caller);
    let tournamentSub = subaccountForTournament(tournamentId);
    
    // Check user's balance
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?userSub;
    });
    
    let fee : Nat = 10_000; // ICP transfer fee
    
    if (balance < amount + fee) {
      return false;
    };
    
    // Transfer from user's deposit subaccount to tournament subaccount (escrow)
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?userSub;
      to = { owner = Principal.fromActor(Gamerholic); subaccount = ?tournamentSub };
      amount = amount;
      fee = ?fee;
      memo = ?ledgerMemo("Tournament entry: " # tournamentId);
      created_at_time = null;
    });
    
    switch (result) {
      case (#Ok(_)) {
        // Record the funding principal for payout authorization
        addUniquePrincipal("tour:" # tournamentId, caller);
        return true;
      };
      case (#Err(_)) {
        return false;
      };
    };
  };
  
  // Debit room challenge entry fee from user's deposit subaccount to room subaccount (escrow)
  public shared({ caller }) func debitRoomChallengeEntryFeeNativeICP(roomId : Text, challengeId : ChallengeId, amount : Nat) : async Bool {
    // The debit must match the table's published buy-in. Previously the caller
    // chose the amount and joinRoomChallenge added entryFee to the prize pool
    // without checking that anything was paid.
    switch (roomChallengeInfo.get(challengeId)) {
      case null { return false };
      case (?chal) {
        if (chal.roomId != roomId) { return false };
        if (chal.status != 1) { return false };
        if (chal.entryFee == 0 or amount != chal.entryFee) { return false };
        if (chal.participantCount >= chal.maxPlayers) { return false };
      };
    };
    let ledger = icrc1LedgerActor();
    let userSub = subaccountForPrincipal(caller);
    let roomSub = subaccountForRoom(roomId);
    
    // Check user's balance
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?userSub;
    });
    
    let fee : Nat = 10_000; // ICP transfer fee
    
    if (balance < amount + fee) {
      return false;
    };
    
    // Transfer from user's deposit subaccount to room subaccount (escrow)
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?userSub;
      to = { owner = Principal.fromActor(Gamerholic); subaccount = ?roomSub };
      amount = amount;
      fee = ?fee;
      memo = ?ledgerMemo("Room challenge entry: " # challengeId);
      created_at_time = null;
    });
    
    switch (result) {
      case (#Ok(_)) {
        // Record the funding principal for room payout authorization (room subaccount shared by challenges)
        addUniquePrincipal("room:" # roomId, caller);
        // A paid seat must be funded by the same caller that takes it.
        addUniquePrincipal("rchal-funded:" # challengeId, caller);
        return true;
      };
      case (#Err(_)) {
        return false;
      };
    };
  };

  // ============================================================================
  // NATIVE ICP PRIZE PAYOUTS
  // All user payouts (winner / host / moderator) land on the Gamerholic canister
  // play subaccount for that principal (subaccountForPrincipal).
  // Platform → external platformFeePrincipal. Community vault → treasury subaccount.
  // Ledger: icpLedgerPrincipal (mainnet ryjl3-tyaaa-aaaaa-aaaba-cai).
  // ============================================================================

  /// Payout/refund idempotency ledger. Auto-stable array (survives upgrades): a paid or
  /// refunded pot must never be payable again after a canister upgrade. Access only via
  /// isPayoutDone / markPayoutDone.
  var nativePayoutDoneList : [(Text, Bool)] = [];

  private func isPayoutDone(key : Text) : Bool {
    for ((k, v) in nativePayoutDoneList.vals()) {
      if (k == key and v) { return true };
    };
    false
  };

  /// Recorded tournament finishing order: (tournament id, [(principal, bps)]).
  /// The payout reads this instead of trusting a caller-supplied list after the fact.
  /// Auto-stable like nativePayoutDoneList, so it survives upgrades.
  var tournamentOrderList : [(Text, [(Principal, Nat)])] = [];

  /// How long a seated player has to dispute a room result before the winner can
  /// claim without every seat confirming. Default one hour.
  var roomResultWindowNs : Nat64 = 3_600_000_000_000;

  private func tournamentOrderGet(id : Text) : [(Principal, Nat)] {
    for ((k, v) in tournamentOrderList.vals()) {
      if (k == id) { return v };
    };
    [];
  };

  private func tournamentOrderPut(id : Text, order : [(Principal, Nat)]) {
    var out : [(Text, [(Principal, Nat)])] = [];
    var found = false;
    for ((k, v) in tournamentOrderList.vals()) {
      if (k == id) {
        found := true;
        out := Array.append(out, [(id, order)]);
      } else {
        out := Array.append(out, [(k, v)]);
      };
    };
    if (not found) { out := Array.append(out, [(id, order)]) };
    tournamentOrderList := out;
  };

  private func markPayoutDone(key : Text) {
    var found = false;
    for ((k, _) in nativePayoutDoneList.vals()) {
      if (k == key) { found := true };
    };
    if (not found) {
      nativePayoutDoneList := Array.append(nativePayoutDoneList, [(key, true)]);
    };
  };

  /// Transfer ICP from an escrow subaccount into a user's play subaccount.
  private func ledgerMemo(memo : Text) : Blob {
    let b = Blob.toArray(Text.encodeUtf8(memo));
    let n = if (b.size() > 8) { 8 } else { b.size() };
    Blob.fromArray(Array.tabulate<Nat8>(n, func(i) { b[i] }))
  };

  private func payUserPlaySub(
    fromSub : Blob,
    toPrincipal : Principal,
    amount : Nat,
    memo : Text,
  ) : async Bool {
    if (amount == 0) { return true };
    let ledger = icrc1LedgerActor();
    let fee : Nat = 10_000;
    if (amount <= fee) { return false };
    let toSub = subaccountForPrincipal(toPrincipal);
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?fromSub;
      to = { owner = Principal.fromActor(Gamerholic); subaccount = ?toSub };
      amount = amount - fee;
      fee = ?fee;
      memo = ?ledgerMemo(memo);
      created_at_time = null;
    });
    switch (result) {
      case (#Ok(_)) { true };
      case (#Err(_)) { false };
    }
  };

  /// Single ICP transfer of `gross` from fromSub (ledger fee deducted from gross).
  private func transferIcpFromSub(
    fromSub : Blob,
    toOwner : Principal,
    toSub : ?Blob,
    gross : Nat,
    memo : Text,
  ) : async Bool {
    if (gross == 0) { return true };
    let ledger = icrc1LedgerActor();
    let fee : Nat = 10_000;
    if (gross <= fee) { return false };
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?fromSub;
      to = { owner = toOwner; subaccount = toSub };
      amount = gross - fee;
      fee = ?fee;
      memo = ?ledgerMemo(memo);
      created_at_time = null;
    });
    switch (result) {
      case (#Ok(_)) { true };
      case (#Err(_)) { false };
    }
  };

  /// Platform fee payout. When platformXftId > 0 and bag is known: 50% → bag, 50% → platform wallet.
  /// If bag missing or amount too small for two transfers, full amount → platform wallet.
  private func payPlatform(fromSub : Blob, amount : Nat, memo : Text) : async Bool {
    if (amount == 0) { return true };
    let fee : Nat = 10_000;
    let bagOpt = platformBagPrincipal;
    switch (bagOpt) {
      case (?bag) {
        // Need room for two ledger fees when splitting
        if (amount > fee * 2) {
          let half = amount / 2;
          let rest = amount - half;
          let okBag = await transferIcpFromSub(
            fromSub,
            bag,
            null,
            half,
            memo # " · bag 50%",
          );
          let okPlat = await transferIcpFromSub(
            fromSub,
            platformFeePrincipal,
            null,
            rest,
            memo # " · platform 50%",
          );
          return okBag or okPlat;
        };
        // Too small to split — all to platform
        await transferIcpFromSub(fromSub, platformFeePrincipal, null, amount, memo)
      };
      case null {
        await transferIcpFromSub(fromSub, platformFeePrincipal, null, amount, memo)
      };
    }
  };

  private func payCommunityVault(fromSub : Blob, amount : Nat, memo : Text) : async Bool {
    if (amount == 0) { return true };
    let ledger = icrc1LedgerActor();
    let fee : Nat = 10_000;
    if (amount <= fee) { return false };
    let treasurySub = subaccountForTreasury();
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?fromSub;
      to = { owner = Principal.fromActor(Gamerholic); subaccount = ?treasurySub };
      amount = amount - fee;
      fee = ?fee;
      memo = ?ledgerMemo(memo);
      created_at_time = null;
    });
    switch (result) {
      case (#Ok(_)) { true };
      case (#Err(_)) { false };
    }
  };

  /**
   * Policy split (bps of pot, sum ≤ 10000):
   * - host present: 500 (5%) default host cut when role present (tournaments/rooms)
   * - moderator present: 200 (2%)
   * - platform: admin-set (heads-up vs tournament knobs; defaults 10% / 5%)
   * - community vault: 100 (1%)
   * - winner: remainder
   */
  private func splitBps(hasHost : Bool, hasMod : Bool, platformBps : Nat) : {
    winner : Nat; host : Nat; mod : Nat; platform : Nat; vault : Nat
  } {
    splitBpsWithHost(if (hasHost) { 500 } else { 0 }, hasMod, platformBps)
  };

  /// Same split with an explicit host cut, used by tournaments so `hostFeeBps`
  /// is honoured instead of a hard-coded 5%.
  private func splitBpsWithHost(hostBps : Nat, hasMod : Bool, platformBps : Nat) : {
    winner : Nat; host : Nat; mod : Nat; platform : Nat; vault : Nat
  } {
    let hostB = if (hostBps > 1000) { 1000 } else { hostBps };
    let modB = if (hasMod) { 200 } else { 0 };
    let vaultB : Nat = 100;
    let capPlatform = if (platformBps > 2000) { 2000 } else { platformBps };
    let fixed = hostB + modB + vaultB;
    // Keep sum ≤ 10000 so winner share is non-negative
    let platformB = if (fixed + capPlatform > 10000) {
      if (fixed >= 10000) { 0 } else { 10000 - fixed }
    } else { capPlatform };
    let taken = fixed + platformB;
    {
      winner = 10000 - taken;
      host = hostB;
      mod = modB;
      platform = platformB;
      vault = vaultB;
    }
  };

  type NativePayoutAmounts = {
    winner : Nat;
    host : Nat;
    mod : Nat;
    platform : Nat;
    vault : Nat;
  };

  private func emptyAmounts() : NativePayoutAmounts {
    { winner = 0; host = 0; mod = 0; platform = 0; vault = 0 }
  };

  /// Core pot distribution from an escrow subaccount.
  private func distributeEscrowNative(
    fromSub : Blob,
    potId : Text,
    balance : Nat,
    winnerPrincipal : Principal,
    hostPrincipal : ?Principal,
    modPrincipal : ?Principal,
    platformBps : Nat,
  ) : async { ok : Bool; err : Text; amounts : NativePayoutAmounts } {
    let fee : Nat = 10_000;
    let minFees = fee * 5;
    if (balance <= minFees) {
      return { ok = false; err = "Insufficient prize pool balance"; amounts = emptyAmounts() };
    };

    let hasHost = switch (hostPrincipal) { case (?_) true; case null false };
    let hasMod = switch (modPrincipal) { case (?_) true; case null false };
    let bps = splitBps(hasHost, hasMod, platformBps);

    let winnerAmt = (balance * bps.winner) / 10000;
    let hostAmt = (balance * bps.host) / 10000;
    let modAmt = (balance * bps.mod) / 10000;
    let platformAmt = (balance * bps.platform) / 10000;
    let vaultAmt = (balance * bps.vault) / 10000;

    var amounts = emptyAmounts();
    var okCount : Nat = 0;

    if (await payUserPlaySub(fromSub, winnerPrincipal, winnerAmt, "Prize winner: " # potId)) {
      amounts := { amounts with winner = if (winnerAmt > fee) { winnerAmt - fee } else { 0 } };
      ignore recordTreasuryTransaction(
        #PrizeDistribution, "ICP", winnerAmt, ?"escrow", ?Principal.toText(winnerPrincipal), null, null,
        "Winner payout · " # potId,
      );
      okCount += 1;
    };

    switch (hostPrincipal) {
      case (?hp) {
        if (hostAmt > 0 and (await payUserPlaySub(fromSub, hp, hostAmt, "Host fee: " # potId))) {
          amounts := { amounts with host = if (hostAmt > fee) { hostAmt - fee } else { 0 } };
          ignore recordTreasuryTransaction(
            #PlatformFee, "ICP", hostAmt, ?"escrow", ?Principal.toText(hp), null, null,
            "Host fee · " # potId,
          );
          okCount += 1;
        };
      };
      case null {};
    };

    switch (modPrincipal) {
      case (?mp) {
        if (modAmt > 0 and (await payUserPlaySub(fromSub, mp, modAmt, "Moderator fee: " # potId))) {
          amounts := { amounts with mod = if (modAmt > fee) { modAmt - fee } else { 0 } };
          ignore recordTreasuryTransaction(
            #PlatformFee, "ICP", modAmt, ?"escrow", ?Principal.toText(mp), null, null,
            "Moderator fee · " # potId,
          );
          okCount += 1;
        };
      };
      case null {};
    };

    if (await payPlatform(fromSub, platformAmt, "Platform fee: " # potId)) {
      amounts := { amounts with platform = if (platformAmt > fee) { platformAmt - fee } else { 0 } };
      ignore recordTreasuryTransaction(
        #PlatformFee, "ICP", platformAmt, ?"escrow", ?"platform", null, null,
        "Platform fee · " # potId,
      );
      okCount += 1;
    };

    if (await payCommunityVault(fromSub, vaultAmt, "Community vault: " # potId)) {
      amounts := { amounts with vault = if (vaultAmt > fee) { vaultAmt - fee } else { 0 } };
      ignore recordTreasuryTransaction(
        #TreasuryAllocation, "ICP", vaultAmt, ?"escrow", ?"community_vault", null, null,
        "Community vault · " # potId,
      );
      okCount += 1;
    };

    if (okCount > 0) {
      { ok = true; err = ""; amounts = amounts }
    } else {
      { ok = false; err = "All transfers failed"; amounts = amounts }
    }
  };

  // Heads-up challenge: winner + optional moderator; platform + vault. No room/tournament host.
  public shared({ caller }) func distributeChallengePrizeNativeICP(
    challengeId : ChallengeId,
    winnerPrincipal : Principal,
    moderatorPrincipal : ?Principal,
  ) : async { ok : Bool; err : Text; amount : Nat; amounts : NativePayoutAmounts } {
    let key = "chal:" # challengeId;
    if (isPayoutDone(key)) {
      return { ok = false; err = "Already paid out"; amount = 0; amounts = emptyAmounts() };
    };

    switch (challenges.get(challengeId)) {
      case null {
        return { ok = false; err = "Challenge not found"; amount = 0; amounts = emptyAmounts() };
      };
      case (?c) {
        // Only a settled, score-final match may pay (status 4 = confirmed/settled).
        if (c.status != 4 or not c.scoreIsFinal) {
          return { ok = false; err = "Score not final / challenge not settled"; amount = 0; amounts = emptyAmounts() };
        };
        // Betable claim gate — the linked market must be resolved first.
        if (not requireBetableSettled(challengeId, c.betable, c.marketId)) {
          return { ok = false; err = "Betable market not settled"; amount = 0; amounts = emptyAmounts() };
        };
        // Winner is the higher score side (player1 = creator, player2 = opponent). Draws pay nothing.
        let winnerAddr = scoreWinnerAddress(c);
        if (winnerAddr == "") {
          return { ok = false; err = "Tie score — no winner to pay"; amount = 0; amounts = emptyAmounts() };
        };
        // Resolve the winning side's principal (recorded at create/join from msg.caller).
        let winnerOpt : ?Principal =
          if (winnerAddr == c.creator) {
            challengeCreatorGet(challengeId)
          } else {
            challengeOpponentGet(challengeId)
          };
        let winnerOk =
          switch (winnerOpt) {
            case (?wp) { Principal.equal(wp, winnerPrincipal) };
            case null {
              // Legacy challenge created before principal capture: the winning side's
              // stored address must itself be this principal's text.
              Principal.toText(winnerPrincipal) == winnerAddr
            };
          };
        if (not winnerOk) {
          return { ok = false; err = "Winner principal does not match recorded match winner"; amount = 0; amounts = emptyAmounts() };
        };
        // Self-claim only: the winner pays out to their own play subaccount.
        if (not Principal.equal(caller, winnerPrincipal) and not isAdminCaller(caller)) {
          return { ok = false; err = "Unauthorized — only the match winner or admin may pay out"; amount = 0; amounts = emptyAmounts() };
        };

        let ledger = icrc1LedgerActor();
        let challengeSub = subaccountForChallenge(challengeId);
        let balance = await ledger.icrc1_balance_of({
          owner = Principal.fromActor(Gamerholic);
          subaccount = ?challengeSub;
        });

        // A moderator cut can only be assigned by an admin.
        let modPayee = if (isAdminCaller(caller)) { moderatorPrincipal } else { null };
        let r = await distributeEscrowNative(
          challengeSub,
          challengeId,
          balance,
          winnerPrincipal,
          null, // no host on pure 1v1
          modPayee,
          headsUpPlatformFeeBps,
        );
        if (r.ok) { markPayoutDone(key) };
        { ok = r.ok; err = r.err; amount = r.amounts.winner; amounts = r.amounts }
      };
    }
  };

  /// Host/admin records the finishing order once, before the payout. The
  /// distribution then ignores any caller-supplied list that disagrees with it.
  public shared({ caller }) func recordTournamentFinishingOrder(
    tournamentId : TournamentId,
    winners : [(Principal, Nat)],
  ) : async { ok : Bool; err : Text } {
    if (isPayoutDone("tourney:" # tournamentId)) {
      return { ok = false; err = "Already paid out" };
    };
    switch (tournaments.get(tournamentId)) {
      case null { return { ok = false; err = "Tournament not found" } };
      case (?t) {
        if (t.status != 2 and t.status != 3) {
          return { ok = false; err = "Tournament is not live or complete" };
        };
        let hostOpt = tourCreatorGet(tournamentId);
        let isHost = switch (hostOpt) {
          case (?hp) { Principal.equal(hp, caller) };
          case null { Principal.toText(caller) == t.creator };
        };
        if (not isAdminCaller(caller) and not isHost) {
          return { ok = false; err = "Unauthorized — only the host or admin may record the order" };
        };
        if (winners.size() == 0) {
          return { ok = false; err = "No winners specified" };
        };
        var totalBps : Nat = 0;
        for ((wp, pctBps) in winners.vals()) {
          if (pctBps == 0) { return { ok = false; err = "Winner split must be positive" } };
          if (pctBps > 10000) { return { ok = false; err = "Winner split exceeds 100%" } };
          totalBps += pctBps;
          if (not isAdminCaller(caller)) {
            let joined = hasJoined(tournamentId, wp) or hasPrincipalIn("tour:" # tournamentId, wp);
            if (not joined) {
              return { ok = false; err = "Winner is not a tournament participant" };
            };
          };
        };
        if (totalBps != 10000) {
          return { ok = false; err = "Winner splits must total 100%" };
        };
        tournamentOrderPut(tournamentId, winners);
        { ok = true; err = "" }
      }
    }
  };

  public query func getTournamentFinishingOrder(id : TournamentId) : async [(Principal, Nat)] {
    tournamentOrderGet(id)
  };

  // Tournament: winners + host + optional mod + platform + vault
  public shared({ caller }) func distributeTournamentPrizesNativeICP(
    tournamentId : TournamentId,
    winners : [(Principal, Nat)], // (principal, bps of winner pool)
    hostPrincipal : Principal,
    moderatorPrincipal : ?Principal,
  ) : async { ok : Bool; err : Text; transfers : Nat; amounts : NativePayoutAmounts } {
    let key = "tourney:" # tournamentId;
    if (isPayoutDone(key)) {
      return { ok = false; err = "Already paid out"; transfers = 0; amounts = emptyAmounts() };
    };

    switch (tournaments.get(tournamentId)) {
      case null {
        return { ok = false; err = "Tournament not found"; transfers = 0; amounts = emptyAmounts() };
      };
      case (?t) {
        if (t.status != 2 and t.status != 3) {
          return { ok = false; err = "Tournament not claimable"; transfers = 0; amounts = emptyAmounts() };
        };
        // Betable claim gate — linked market must be resolved first.
        if (not requireBetableSettled(tournamentId, t.betable, t.marketId)) {
          return { ok = false; err = "Betable market not settled"; transfers = 0; amounts = emptyAmounts() };
        };

        // Authorize the caller: admin | recorded host (msg.caller at create) | a recorded
        // player (joined or funded). Legacy tournaments without a recorded host principal
        // fall back to the stored creator text when it is principal-shaped.
        let hostOpt = tourCreatorGet(tournamentId);
        let isHost = switch (hostOpt) {
          case (?hp) { Principal.equal(hp, caller) };
          case null { Principal.toText(caller) == t.creator };
        };
        // Only the recorded host or an admin may choose the winner split. Letting any
        // joined player supply the list let a participant name themselves at 100%.
        if (not isAdminCaller(caller) and not isHost) {
          return { ok = false; err = "Unauthorized — only the tournament host or admin may pay out"; transfers = 0; amounts = emptyAmounts() };
        };

        // Prefer the order recorded on-chain; a caller-supplied list is only a
        // legacy fallback (and is stored before paying).
        let recordedOrder = tournamentOrderGet(tournamentId);
        let payoutWinners : [(Principal, Nat)] =
          if (recordedOrder.size() > 0) { recordedOrder } else { winners };
        if (payoutWinners.size() == 0) {
          return { ok = false; err = "No winners specified"; transfers = 0; amounts = emptyAmounts() };
        };
        var totalBps : Nat = 0;
        for ((_, pctBps) in payoutWinners.vals()) {
          if (pctBps > 10000) {
            return { ok = false; err = "Winner split exceeds 100%"; transfers = 0; amounts = emptyAmounts() };
          };
          totalBps += pctBps;
        };
        if (totalBps != 10000) {
          return { ok = false; err = "Winner splits must total 100%"; transfers = 0; amounts = emptyAmounts() };
        };
        if (not isAdminCaller(caller)) {
          for ((wp, _) in payoutWinners.vals()) {
            let isWinner = hasJoined(tournamentId, wp) or hasPrincipalIn("tour:" # tournamentId, wp) or Principal.equal(wp, caller);
            if (not isWinner) {
              return { ok = false; err = "Winner is not a tournament participant"; transfers = 0; amounts = emptyAmounts() };
            };
          };
        };
        if (recordedOrder.size() == 0) {
          tournamentOrderPut(tournamentId, payoutWinners);
        };

        let ledger = icrc1LedgerActor();
        let tournamentSub = subaccountForTournament(tournamentId);
        let balance = await ledger.icrc1_balance_of({
          owner = Principal.fromActor(Gamerholic);
          subaccount = ?tournamentSub;
        });
        let fee : Nat = 10_000;
        if (balance <= fee * 5) {
          return { ok = false; err = "Insufficient prize pool balance"; transfers = 0; amounts = emptyAmounts() };
        };

        // Host cut payee: recorded creator principal when known, else caller-supplied host
        // (legacy tournaments). Prevents username→winner fallbacks diverting the host cut.
        let hostPayee = switch (hostOpt) { case (?hp) { hp }; case null { hostPrincipal } };

        // A moderator cut can only be assigned by an admin; a host/player must not
        // be able to route 2% to an arbitrary principal.
        let modPayee = if (isAdminCaller(caller)) { moderatorPrincipal } else { null };
        let hasMod = switch (modPayee) { case (?_) true; case null false };
        let hostFee = if (t.hostFeeBps > 1000) { 1000 } else { t.hostFeeBps };
        let bps = splitBpsWithHost(hostFee, hasMod, tournamentPlatformFeeBps);
        let winnersPool = (balance * bps.winner) / 10000;
        let hostAmt = (balance * bps.host) / 10000;
        let modAmt = (balance * bps.mod) / 10000;
        let platformAmt = (balance * bps.platform) / 10000;
        let vaultAmt = (balance * bps.vault) / 10000;

        var amounts = emptyAmounts();
        var transfers : Nat = 0;

        for ((wp, pctBps) in payoutWinners.vals()) {
          let share = (winnersPool * pctBps) / 10000;
          if (await payUserPlaySub(tournamentSub, wp, share, "Tournament prize: " # tournamentId)) {
            amounts := {
              amounts with
              winner = amounts.winner + (if (share > fee) { share - fee } else { 0 })
            };
            transfers += 1;
          };
        };

        if (hostAmt > 0) {
          if (await payUserPlaySub(tournamentSub, hostPayee, hostAmt, "Tournament host: " # tournamentId)) {
            amounts := { amounts with host = if (hostAmt > fee) { hostAmt - fee } else { 0 } };
            transfers += 1;
          };
        };

        switch (modPayee) {
          case (?mp) {
            if (modAmt > 0) {
              if (await payUserPlaySub(tournamentSub, mp, modAmt, "Tournament mod: " # tournamentId)) {
                amounts := { amounts with mod = if (modAmt > fee) { modAmt - fee } else { 0 } };
                transfers += 1;
              };
            };
          };
          case null {};
        };

        if (await payPlatform(tournamentSub, platformAmt, "Tournament platform: " # tournamentId)) {
          amounts := { amounts with platform = if (platformAmt > fee) { platformAmt - fee } else { 0 } };
          transfers += 1;
        };
        if (await payCommunityVault(tournamentSub, vaultAmt, "Tournament vault: " # tournamentId)) {
          amounts := { amounts with vault = if (vaultAmt > fee) { vaultAmt - fee } else { 0 } };
          transfers += 1;
        };

        if (transfers > 0) { markPayoutDone(key) };
        { ok = transfers > 0; err = if (transfers > 0) { "" } else { "All transfers failed" }; transfers = transfers; amounts = amounts }
      };
    }
  };

  /// Team-entry tournament payout: recorded host cut + platform/vault legs, then each
  /// roster member's win-split bps of the winner pool. Members' principals come from
  /// teamMemberPrincipals (recorded at create / invite accept) or principal-shaped
  /// member addresses. Host (or admin) triggers after claimTournamentTeam.
  public shared({ caller }) func distributeTournamentTeamNativeICP(
    tournamentId : TournamentId,
    winningTeamId : TeamId,
    moderatorPrincipal : ?Principal,
  ) : async { ok : Bool; err : Text; amounts : NativePayoutAmounts } {
    let key = "tourney:" # tournamentId;
    if (isPayoutDone(key)) {
      return { ok = false; err = "Already paid out"; amounts = emptyAmounts() };
    };
    switch (tournaments.get(tournamentId)) {
      case null {
        return { ok = false; err = "Tournament not found"; amounts = emptyAmounts() };
      };
      case (?t) {
        if (not t.teamEntry) {
          return { ok = false; err = "Not a team-entry tournament"; amounts = emptyAmounts() };
        };
        if (t.status != 2 and t.status != 3) {
          return { ok = false; err = "Tournament not claimable"; amounts = emptyAmounts() };
        };
        if (not requireBetableSettled(tournamentId, t.betable, t.marketId)) {
          return { ok = false; err = "Betable market not settled"; amounts = emptyAmounts() };
        };
        let hostOpt = tourCreatorGet(tournamentId);
        let isHost = switch (hostOpt) {
          case (?hp) { Principal.equal(hp, caller) };
          case null { Principal.toText(caller) == t.creator };
        };
        if (not isAdminCaller(caller) and not isHost) {
          return { ok = false; err = "Unauthorized — only tournament host or admin may pay out"; amounts = emptyAmounts() };
        };
        switch (teams.get(winningTeamId)) {
          case null {
            return { ok = false; err = "Winning team not found"; amounts = emptyAmounts() };
          };
          case (?team) {
            if (not team.isActive) {
              return { ok = false; err = "Winning team is not active"; amounts = emptyAmounts() };
            };
          };
        };
        let splits = getTeamSplits(winningTeamId);
        if (splits.size() == 0 or teamSplitsTotal(splits) != 10000) {
          return { ok = false; err = "Team splits must be allocated and total 100%"; amounts = emptyAmounts() };
        };
        // Resolve every >0 member share to a principal first — no partial payouts.
        var winners : [(Principal, Nat)] = [];
        for (s in splits.vals()) {
          if (s.winSplitBps > 0) {
            let mp = teamMemberPrincipalOf(winningTeamId, s.member);
            switch (mp) {
              case (?p) {
                winners := Array.append(winners, [(p, s.winSplitBps)]);
              };
              case null {
                return { ok = false; err = "No on-chain principal for team member — member must accept/refresh invite"; amounts = emptyAmounts() };
              };
            };
          };
        };
        if (winners.size() == 0) {
          return { ok = false; err = "No payable team members"; amounts = emptyAmounts() };
        };

        let ledger = icrc1LedgerActor();
        let tournamentSub = subaccountForTournament(tournamentId);
        let balance = await ledger.icrc1_balance_of({
          owner = Principal.fromActor(Gamerholic);
          subaccount = ?tournamentSub;
        });
        let fee : Nat = 10_000;
        if (balance <= fee * 5) {
          return { ok = false; err = "Insufficient prize pool balance"; amounts = emptyAmounts() };
        };

        // Host cut payee: recorded creator principal when known, else the caller
        // (legacy host by creator text or admin). Text addresses are never parsed.
        let hostPayee = switch (hostOpt) {
          case (?hp) { hp };
          case null { caller };
        };

        // A moderator cut can only be assigned by an admin; a host/player must not
        // be able to route 2% to an arbitrary principal.
        let modPayee = if (isAdminCaller(caller)) { moderatorPrincipal } else { null };
        let hasMod = switch (modPayee) { case (?_) true; case null false };
        let hostFee = if (t.hostFeeBps > 1000) { 1000 } else { t.hostFeeBps };
        let bps = splitBpsWithHost(hostFee, hasMod, tournamentPlatformFeeBps);
        let winnersPool = (balance * bps.winner) / 10000;
        let hostAmt = (balance * bps.host) / 10000;
        let modAmt = (balance * bps.mod) / 10000;
        let platformAmt = (balance * bps.platform) / 10000;
        let vaultAmt = (balance * bps.vault) / 10000;

        var amounts = emptyAmounts();
        var transfers : Nat = 0;

        for ((wp, pctBps) in winners.vals()) {
          let share = (winnersPool * pctBps) / 10000;
          if (await payUserPlaySub(tournamentSub, wp, share, "Team prize: " # tournamentId)) {
            amounts := {
              amounts with
              winner = amounts.winner + (if (share > fee) { share - fee } else { 0 })
            };
            transfers += 1;
          };
        };

        if (hostAmt > 0) {
          if (await payUserPlaySub(tournamentSub, hostPayee, hostAmt, "Tournament host: " # tournamentId)) {
            amounts := { amounts with host = if (hostAmt > fee) { hostAmt - fee } else { 0 } };
            transfers += 1;
          };
        };

        switch (modPayee) {
          case (?mp) {
            if (modAmt > 0) {
              if (await payUserPlaySub(tournamentSub, mp, modAmt, "Tournament mod: " # tournamentId)) {
                amounts := { amounts with mod = if (modAmt > fee) { modAmt - fee } else { 0 } };
                transfers += 1;
              };
            };
          };
          case null {};
        };

        if (await payPlatform(tournamentSub, platformAmt, "Tournament platform: " # tournamentId)) {
          amounts := { amounts with platform = if (platformAmt > fee) { platformAmt - fee } else { 0 } };
          transfers += 1;
        };
        if (await payCommunityVault(tournamentSub, vaultAmt, "Tournament vault: " # tournamentId)) {
          amounts := { amounts with vault = if (vaultAmt > fee) { vaultAmt - fee } else { 0 } };
          transfers += 1;
        };

        if (transfers > 0) { markPayoutDone(key) };
        {
          ok = transfers > 0;
          err = if (transfers > 0) { "" } else { "All transfers failed" };
          amounts = amounts;
        }
      };
    }
  };

  // Room FFA table: winner + room host + optional mod + platform + vault
  /// Migration helpers: backfill the authoritative principal on legacy records.
  public shared({ caller }) func adminSetChallengeSeatPrincipal(
    challengeId : ChallengeId,
    seat : Text,
    principal : Principal,
  ) : async Bool {
    if (not isAdminCaller(caller)) { return false };
    switch (challenges.get(challengeId)) {
      case null { false };
      case (?c) {
        if (seat == "creator") {
          challengeCreatorPut(challengeId, principal);
          challenges.put(challengeId, { c with creator = Principal.toText(principal) });
        } else if (seat == "opponent") {
          challengeOpponentPut(challengeId, principal);
          challenges.put(challengeId, { c with opponent = Principal.toText(principal) });
        } else { return false };
        true
      }
    }
  };

  public shared({ caller }) func adminSetRoomTableCreator(
    challengeId : ChallengeId,
    principal : Principal,
  ) : async Bool {
    if (not isAdminCaller(caller)) { return false };
    switch (roomChallengeInfo.get(challengeId)) {
      case null { false };
      case (?_) {
        recordRoomSeat(challengeId, "__table_creator__", principal);
        true
      }
    }
  };

  public shared({ caller }) func adminSetTournamentHost(
    tournamentId : TournamentId,
    principal : Principal,
  ) : async Bool {
    if (not isAdminCaller(caller)) { return false };
    switch (tournaments.get(tournamentId)) {
      case null { false };
      case (?_) {
        tourCreatorPut(tournamentId, principal);
        true
      }
    }
  };

  /// How many seated principals must confirm a room result, and how many have.
  private func roomConfirmationState(chal : RoomChallengeInfo) : {
    needed : Nat; confirmed : Nat; missing : Nat
  } {
    var needed : Nat = 0;
    var confirmed : Nat = 0;
    var missing : Nat = 0;
    for (user in chal.participants.vals()) {
      switch (roomSeatPrincipal(chal.id, user)) {
        case null { missing += 1 };
        case (?p) {
          needed += 1;
          if (hasPrincipalIn("rchal-confirm:" # chal.id, p)) { confirmed += 1 };
        };
      };
    };
    { needed = needed; confirmed = confirmed; missing = missing }
  };

  /// A seated player confirms the recorded room winner. The winner's claim also
  /// counts as their own confirmation; every other seated human must confirm
  /// before the native payout, unless an admin resolves the table.
  public shared({ caller }) func confirmRoomChallengeResult(challengeId : ChallengeId) : async Bool {
    switch (roomChallengeInfo.get(challengeId)) {
      case null { false };
      case (?chal) {
        if (chal.status != 3 or chal.winner == "") { return false };
        var isSeat = false;
        for (user in chal.participants.vals()) {
          switch (roomSeatPrincipal(challengeId, user)) {
            case (?p) { if (Principal.equal(p, caller)) { isSeat := true } };
            case null {};
          };
        };
        if (not isSeat and not isAdminCaller(caller)) { return false };
        addUniquePrincipal("rchal-confirm:" # challengeId, caller);
        true
      }
    }
  };

  /// A seated non-winner can dispute the recorded result during the window.
  /// The table moves to status 5 and only an admin can resolve it.
  public shared({ caller }) func disputeRoomChallengeResult(
    challengeId : ChallengeId,
    reason : Text,
  ) : async Bool {
    switch (roomChallengeInfo.get(challengeId)) {
      case null { false };
      case (?chal) {
        if (chal.status != 3 or chal.winner == "") { return false };
        let now = Nat64.fromNat(Int.abs(Time.now()));
        if (now > chal.completedAt + roomResultWindowNs) { return false };
        var isSeat = false;
        for (user in chal.participants.vals()) {
          switch (roomSeatPrincipal(challengeId, user)) {
            case (?p) { if (Principal.equal(p, caller)) { isSeat := true } };
            case null {};
          };
        };
        if (not isSeat) { return false };
        if (Principal.toText(caller) == chal.winner) { return false };
        ignore reason;
        roomChallengeInfo.put(challengeId, { chal with status = 5 });
        true
      }
    }
  };

  /// Admin resolves a disputed table, setting the winner.
  public shared({ caller }) func adminResolveRoomChallenge(
    challengeId : ChallengeId,
    winner : Address,
  ) : async Bool {
    if (not isAdminCaller(caller)) { return false };
    switch (roomChallengeInfo.get(challengeId)) {
      case null { false };
      case (?chal) {
        var isParticipant = false;
        for (p in chal.participants.vals()) { if (p == winner) { isParticipant := true } };
        if (not isParticipant) { return false };
        let now = Nat64.fromNat(Int.abs(Time.now()));
        roomChallengeInfo.put(challengeId, {
          chal with
          status = 3;
          winner = winner;
          completedAt = now;
        });
        true
      }
    }
  };

  public shared({ caller }) func setRoomResultWindow(ns : Nat64) : async Bool {
    if (not isAdminCaller(caller)) { return false };
    if (ns < 60_000_000_000) { return false };
    if (ns > 604_800_000_000_000) { return false };
    roomResultWindowNs := ns;
    true
  };

  public query func getRoomResultWindow() : async Nat64 {
    roomResultWindowNs
  };

  public query func getRoomChallengeConfirmations(challengeId : ChallengeId) : async {
    needed : Nat; confirmed : Nat; missing : Nat
  } {
    switch (roomChallengeInfo.get(challengeId)) {
      case null { { needed = 0; confirmed = 0; missing = 0 } };
      case (?chal) { roomConfirmationState(chal) }
    }
  };

  public shared({ caller }) func distributeRoomChallengePrizeNativeICP(
    roomId : Text,
    challengeId : ChallengeId,
    winnerPrincipal : Principal,
    hostPrincipal : Principal,
    moderatorPrincipal : ?Principal,
  ) : async { ok : Bool; err : Text; amounts : NativePayoutAmounts } {
    let key = "room:" # challengeId;
    if (isPayoutDone(key)) {
      return { ok = false; err = "Already paid out"; amounts = emptyAmounts() };
    };

    switch (roomChallengeInfo.get(challengeId)) {
      case null {
        return { ok = false; err = "Room game not found"; amounts = emptyAmounts() };
      };
      case (?chal) {
        // Challenge must belong to the given room escrow.
        let belongs = switch (roomChallenges.get(roomId)) {
          case (?ids) {
            var okIds = false;
            for (cid in ids.vals()) { if (cid == challengeId) { okIds := true } };
            okIds
          };
          case null false;
        };
        if (not belongs) {
          return { ok = false; err = "Challenge does not belong to room"; amounts = emptyAmounts() };
        };
        // Winner recorded on-chain (status 3 = settled) and the claimant must be the
        // principal that took the winning seat (recorded at joinRoomChallenge).
        if (chal.status != 3 or chal.winner == "") {
          return { ok = false; err = "Room game not settled"; amounts = emptyAmounts() };
        };
        let seatOpt = roomSeatPrincipal(challengeId, chal.winner);
        let winnerOk = switch (seatOpt) {
          case (?sp) { Principal.equal(sp, winnerPrincipal) };
          case null {
            // Legacy room challenge without seat capture: winner must at least be a
            // funder of this room and claim themselves.
            Principal.equal(caller, winnerPrincipal) and hasPrincipalIn("room:" # roomId, winnerPrincipal)
          };
        };
        if (not winnerOk) {
          return { ok = false; err = "Winner principal does not match the recorded room winner"; amounts = emptyAmounts() };
        };
        if (not Principal.equal(caller, winnerPrincipal) and not isAdminCaller(caller)) {
          return { ok = false; err = "Unauthorized — only the room winner or admin may claim"; amounts = emptyAmounts() };
        };

        // The winner's claim is their confirmation. Every other seated human must
        // have confirmed too, so one host cannot settle a table alone.
        let adminCaller = isAdminCaller(caller);
        if (Principal.equal(caller, winnerPrincipal)) {
          addUniquePrincipal("rchal-confirm:" # challengeId, caller);
        };
        let conf = roomConfirmationState(chal);
        let now = Nat64.fromNat(Int.abs(Time.now()));
        let confirmedAll = conf.missing == 0 and conf.confirmed >= conf.needed;
        let windowPassed = chal.completedAt != 0 and now >= chal.completedAt + roomResultWindowNs;
        // An absent or disconnected player must not freeze the pot forever: the
        // winner may claim once the dispute window closes, unless someone
        // actually disputed the result (which sets status 5).
        if (not adminCaller and not confirmedAll and not windowPassed) {
          return { ok = false; err = "Result not confirmed yet — wait for the other seats or the dispute window"; amounts = emptyAmounts() };
        };

        // Room host cut payee: recorded room creator principal when known, else legacy param.
        let hostPayee = switch (roomCreatorGet(roomId)) {
          case (?rp) { rp };
          case null { hostPrincipal };
        };

        let ledger = icrc1LedgerActor();
        let roomSub = subaccountForRoom(roomId);
        let balance = await ledger.icrc1_balance_of({
          owner = Principal.fromActor(Gamerholic);
          subaccount = ?roomSub;
        });
        // The room escrow subaccount is shared by every table in the room. Cap this
        // table's distribution to its own booked pot (sum of seated buy-ins) so other
        // tables' buy-ins are not swept. If the table was under-funded (free seats),
        // distribute whatever actually remains.
        let bookedPot = chal.prizePool;
        let payoutBalance = if (balance > bookedPot) { bookedPot } else { balance };

        // A moderator cut can only be assigned by an admin.
        let modPayee = if (isAdminCaller(caller)) { moderatorPrincipal } else { null };
        let r = await distributeEscrowNative(
          roomSub,
          challengeId,
          payoutBalance,
          winnerPrincipal,
          ?hostPayee,
          modPayee,
          tournamentPlatformFeeBps,
        );
        if (r.ok) { markPayoutDone(key) };
        r
      };
    }
  };

  /// Refund a cancelled heads-up challenge (status 0/6) to the principals that funded
  /// its escrow (equal split). Only funders or admins may trigger; refunds are real
  /// ledger legs to each funder's play subaccount. Sets the payout-done marker so a
  /// cancelled challenge can never also be distributed as a prize.
  public shared({ caller }) func refundCancelledChallenge(id : ChallengeId) : async { ok : Bool; err : Text } {
    let key = "chal:" # id;
    if (isPayoutDone(key)) {
      return { ok = false; err = "Already refunded / paid out" };
    };
    switch (challenges.get(id)) {
      case null { { ok = false; err = "Challenge not found" } };
      case (?c) {
        if (c.status != 0 and c.status != 6) {
          return { ok = false; err = "Challenge is not cancelled" };
        };
        let funders = escrowFundersOf(key);
        if (funders.size() == 0) {
          return { ok = false; err = "No recorded funders for this challenge — admin manual handling required" };
        };
        var callerAllowed = isAdminCaller(caller);
        if (not callerAllowed) {
          for (f in funders.vals()) {
            if (Principal.equal(f, caller)) { callerAllowed := true };
          };
        };
        if (not callerAllowed) {
          return { ok = false; err = "Unauthorized — only escrow funders or admin may refund" };
        };
        let ledger = icrc1LedgerActor();
        let sub = subaccountForChallenge(id);
        let balance = await ledger.icrc1_balance_of({
          owner = Principal.fromActor(Gamerholic);
          subaccount = ?sub;
        });
        let fee : Nat = 10_000;
        if (balance <= fee) {
          return { ok = false; err = "Nothing to refund (escrow empty)" };
        };
        let perShare = balance / funders.size();
        var sent : Nat = 0;
        for (f in funders.vals()) {
          if (await payUserPlaySub(sub, f, perShare, "Refund cancelled challenge: " # id)) {
            sent += 1;
          };
        };
        if (sent == 0) {
          return { ok = false; err = "Refund transfers failed" };
        };
        markPayoutDone(key);
        ignore recordTreasuryTransaction(
          #Withdrawal,
          "ICP",
          perShare * funders.size(),
          ?"challenge_escrow",
          ?"players",
          ?id,
          null,
          "Cancelled challenge escrow refund " # id
        );
        { ok = true; err = "" }
      };
    }
  };

  /// Refund a cancelled tournament (status 0) to the principals that funded its escrow
  /// (equal split). Caller: a funder, the recorded host, or admin. Real ledger legs.
  public shared({ caller }) func refundCancelledTournament(id : TournamentId) : async { ok : Bool; err : Text } {
    let key = "tour:" # id;
    if (isPayoutDone("tourney:" # id)) {
      return { ok = false; err = "Already paid out / refunded" };
    };
    switch (tournaments.get(id)) {
      case null { { ok = false; err = "Tournament not found" } };
      case (?t) {
        if (t.status != 0) {
          return { ok = false; err = "Tournament is not cancelled" };
        };
        let funders = escrowFundersOf(key);
        if (funders.size() == 0) {
          return { ok = false; err = "No recorded funders for this tournament — admin manual handling required" };
        };
        var callerAllowed = isAdminCaller(caller);
        if (not callerAllowed) {
          for (f in funders.vals()) {
            if (Principal.equal(f, caller)) { callerAllowed := true };
          };
        };
        if (not callerAllowed) {
          let hostOk = switch (tourCreatorGet(id)) {
            case (?hp) { Principal.equal(hp, caller) };
            case null { Principal.toText(caller) == t.creator };
          };
          callerAllowed := hostOk;
        };
        if (not callerAllowed) {
          return { ok = false; err = "Unauthorized — only escrow funders, the host, or admin may refund" };
        };
        let ledger = icrc1LedgerActor();
        let sub = subaccountForTournament(id);
        let balance = await ledger.icrc1_balance_of({
          owner = Principal.fromActor(Gamerholic);
          subaccount = ?sub;
        });
        let fee : Nat = 10_000;
        if (balance <= fee) {
          return { ok = false; err = "Nothing to refund (escrow empty)" };
        };
        let perShare = balance / funders.size();
        var sent : Nat = 0;
        for (f in funders.vals()) {
          if (await payUserPlaySub(sub, f, perShare, "Refund cancelled tournament: " # id)) {
            sent += 1;
          };
        };
        if (sent == 0) {
          return { ok = false; err = "Refund transfers failed" };
        };
        markPayoutDone("tourney:" # id);
        ignore recordTreasuryTransaction(
          #Withdrawal,
          "ICP",
          perShare * funders.size(),
          ?"tournament_escrow",
          ?"players",
          null,
          ?id,
          "Cancelled tournament escrow refund " # id
        );
        { ok = true; err = "" }
      };
    }
  };

  /// Arcade claim: move ICP from arcade game escrow subaccount → user play subaccount.
  public shared({ caller }) func claimArcadeWinningsNativeICP(
    gameId : Text,
    amount : Nat,
  ) : async { ok : Bool; err : Text; amount : Nat } {
    if (amount == 0) { return { ok = false; err = "Zero amount"; amount = 0 } };
    let ledger = icrc1LedgerActor();
    let fee : Nat = 10_000;
    let arcadeSub = subaccountForChallenge("arcade:" # gameId); // reuse derivation
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?arcadeSub;
    });
    if (balance < amount) {
      return { ok = false; err = "Insufficient arcade escrow"; amount = 0 };
    };
    let pay = if (amount > balance) { balance } else { amount };
    let ok = await payUserPlaySub(arcadeSub, caller, pay, "Arcade claim: " # gameId);
    if (ok) {
      { ok = true; err = ""; amount = if (pay > fee) { pay - fee } else { 0 } }
    } else {
      { ok = false; err = "Transfer failed"; amount = 0 }
    }
  };

  /// Shop merch: debit buyer play subaccount → platform wallet (full amount).
  /// `amount` is e8s for the order total (ICP). Caller pays ledger fee on top.
  /// Memo includes orderId for reconciliation.
  public shared({ caller }) func debitShopMerchNativeICP(
    orderId : Text,
    amount : Nat,
  ) : async { ok : Bool; err : Text } {
    if (amount == 0) {
      return { ok = true; err = "" };
    };
    if (Text.size(orderId) == 0) {
      return { ok = false; err = "Missing order id" };
    };
    let ledger = icrc1LedgerActor();
    let userSub = subaccountForPrincipal(caller);
    let xferFee : Nat = 10_000;
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?userSub;
    });
    if (balance < amount + xferFee) {
      return {
        ok = false;
        err = "Insufficient play-subaccount ICP (need order total + 0.0001 fee)";
      };
    };
    // Credit platform the full merch amount; fee is taken separately from play sub.
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?userSub;
      to = { owner = platformFeePrincipal; subaccount = null };
      amount = amount;
      fee = ?xferFee;
      memo = ?ledgerMemo("Shop merch: " # orderId);
      created_at_time = null;
    });
    switch (result) {
      case (#Ok(_)) {
        ignore recordTreasuryTransaction(
          #PlatformFee,
          "ICP",
          amount,
          ?Principal.toText(caller),
          ?"platform",
          null,
          null,
          "Shop merch order " # orderId,
        );
        { ok = true; err = "" }
      };
      case (#Err(e)) {
        { ok = false; err = "Ledger transfer failed: " # icrc1TransferErrorText(e) }
      };
    };
  };

  /// Debit admin-set arcade **submit** fee: user play sub → platform wallet.
  /// Charged once per gameId when a creator ships a cabinet for community testing.
  /// Idempotent: second debit for same gameId + same caller returns ok (save retry).
  /// Amount is always `arcadeSubmitFeeE8s` (not client-supplied).
  public shared({ caller }) func debitArcadeSubmitFeeNativeICP(
    gameId : Text,
  ) : async { ok : Bool; err : Text } {
    if (Text.size(gameId) == 0) {
      return { ok = false; err = "Missing game id" };
    };
    switch (arcadeSubmitPaid.get(gameId)) {
      case (?p) {
        if (Principal.equal(p, caller)) {
          return { ok = true; err = "" };
        };
        return { ok = false; err = "Submit fee already paid by another principal" };
      };
      case null {};
    };
    let amount = arcadeSubmitFeeE8s;
    if (amount == 0) {
      arcadeSubmitPaid.put(gameId, caller);
      return { ok = true; err = "" };
    };
    let ledger = icrc1LedgerActor();
    let userSub = subaccountForPrincipal(caller);
    let xferFee : Nat = 10_000;
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?userSub;
    });
    if (balance < amount + xferFee) {
      return {
        ok = false;
        err = "Insufficient play-subaccount ICP for arcade submit fee (need fee + 0.0001 ledger). balance_e8s="
          # Nat.toText(balance)
          # " need_e8s="
          # Nat.toText(amount + xferFee);
      };
    };
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?userSub;
      to = { owner = platformFeePrincipal; subaccount = null };
      amount = amount;
      fee = ?xferFee;
      memo = ?ledgerMemo("Arcade submit fee: " # gameId);
      created_at_time = null;
    });
    switch (result) {
      case (#Ok(_)) {
        arcadeSubmitPaid.put(gameId, caller);
        ignore recordTreasuryTransaction(
          #PlatformFee,
          "ICP",
          amount,
          ?Principal.toText(caller),
          ?"platform",
          null,
          null,
          "Arcade submit-for-testing fee · " # gameId,
        );
        { ok = true; err = "" }
      };
      case (#Err(e)) {
        { ok = false; err = "Ledger transfer failed: " # icrc1TransferErrorText(e) }
      };
    };
  };

  /// Debit play fee: user play sub → arcade escrow; platform cut (admin bps) → platform wallet.
  /// Native ICP ledger: ryjl3-tyaaa-aaaaa-aaaba-cai (mainnet).
  /// Returns structured err so FE can show ledger failures (not silent false / candid traps).
  public shared({ caller }) func debitArcadePlayFeeNativeICP(
    gameId : Text,
    amount : Nat,
  ) : async { ok : Bool; err : Text } {
    await arcadeDebitToEscrow(caller, gameId, amount)
  };

  /// Paid insert for the CBL cabinet: same escrow split as a play fee, but the ICP
  /// amount is derived on-chain from the USD insert price and the ICP/USD rate.
  /// A client can overpay a client-supplied fee; it cannot choose this amount.
  public shared({ caller }) func debitCblInsertNativeICP(
    gameId : Text,
  ) : async { ok : Bool; err : Text; amount : Nat } {
    let amount = cblInsertFeeE8s();
    if (amount == 0) {
      return { ok = false; err = "Paid inserts are paused (ICP/USD rate unset)"; amount = 0 };
    };
    let r = await arcadeDebitToEscrow(caller, gameId, amount);
    { ok = r.ok; err = r.err; amount };
  };

  /// USD insert price converted to ICP e8s with integer math.
  /// fee_e8s = usd_micros * 1e8 / (icp_usd_micros), rounded up by one e8s when
  /// the division truncates, so escrow never under-funds the advertised prize.
  func cblInsertFeeE8s() : Nat {
    if (arcadeInsertUsdMicros == 0 or arcadeIcpUsdMicros == 0) { return 0 };
    let raw = (arcadeInsertUsdMicros * 100_000_000) / arcadeIcpUsdMicros;
    let exact = (raw * arcadeIcpUsdMicros) == (arcadeInsertUsdMicros * 100_000_000);
    if (exact) { raw } else { raw + 1 };
  };

  /// Shared arcade debit: allow client-chosen amount (legacy cabinets) or a
  /// policy amount (CBL inserts).
  func arcadeDebitToEscrow(
    payer : Principal,
    gameId : Text,
    amount : Nat,
  ) : async { ok : Bool; err : Text } {
    if (amount == 0) { return { ok = true; err = "" } };
    if (Text.size(gameId) == 0) {
      return { ok = false; err = "Missing game id" };
    };
    let ledger = icrc1LedgerActor();
    let userSub = subaccountForPrincipal(payer);
    let arcadeSub = subaccountForChallenge("arcade:" # gameId);
    let xferFee : Nat = 10_000;
    let balance = await ledger.icrc1_balance_of({
      owner = Principal.fromActor(Gamerholic);
      subaccount = ?userSub;
    });
    // Platform may split bag+wallet (2) + escrow (1) → reserve up to 3× ledger fee
    let feeLegs : Nat = if (platformXftId > 0) { 3 } else { 2 };
    if (balance < amount + xferFee * feeLegs) {
      return {
        ok = false;
        err = "Insufficient play-subaccount ICP (need fee + ledger fees). balance_e8s="
          # Nat.toText(balance)
          # " need_e8s="
          # Nat.toText(amount + xferFee * feeLegs);
      };
    };

    let platformCut = (amount * arcadePlatformFeeBps) / 10000;
    let toEscrow = if (amount > platformCut) { amount - platformCut } else { 0 };

    // May need 2 platform legs (bag + wallet) when platformXftId > 0 → reserve extra fee in balance check above
    if (platformCut > xferFee) {
      let paid = await payPlatform(userSub, platformCut, "Arcade platform fee: " # gameId);
      if (not paid) {
        return {
          ok = false;
          err = "Platform fee transfer failed";
        };
      };
      ignore recordTreasuryTransaction(
        #PlatformFee,
        "ICP",
        platformCut,
        ?Principal.toText(payer),
        ?"platform",
        null,
        null,
        "Arcade platform fee " # Nat.toText(arcadePlatformFeeBps) # " bps · " # gameId
          # (if (platformXftId > 0) { " · bag split 50%" } else { "" }),
      );
    };

    if (toEscrow == 0) { return { ok = true; err = "" } };
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?userSub;
      to = { owner = Principal.fromActor(Gamerholic); subaccount = ?arcadeSub };
      amount = toEscrow;
      fee = ?xferFee;
      memo = ?ledgerMemo("Arcade fee: " # gameId);
      created_at_time = null;
    });
    switch (result) {
      case (#Ok(_)) {
        ignore recordTreasuryTransaction(
          #Deposit,
          "ICP",
          toEscrow,
          ?Principal.toText(payer),
          ?"arcade_escrow",
          null,
          null,
          "Arcade play fee escrow · " # gameId,
        );
        { ok = true; err = "" }
      };
      case (#Err(e)) {
        {
          ok = false;
          err = "Arcade escrow transfer: " # icrc1TransferErrorText(e);
        }
      };
    }
  };

  // Helper function to convert Nat64 to Nat for text conversion
  func nat64ToText(n : Nat64) : Text {
    Nat.toText(Nat64.toNat(n))
  };

  // Helper function to verify if token is supported
  func isTokenSupported(tokenId : Text) : Bool {
    switch (supportedTokens.get(tokenId)) {
      case (?_) true;
      case null false;
    }
  };

  // Helper function to convert amount to token decimals
  func convertToTokenDecimals(amount : Nat, tokenId : Text) : Nat {
    switch (supportedTokens.get(tokenId)) {
      case (?tokenInfo) {
        // Convert amount to token's decimal representation
        amount * Nat.pow(10, Nat8.toNat(tokenInfo.decimals))
      };
      case null amount; // Default to no conversion if token not found
    }
  };

  // Helper function to get next power of two for tournament bracket sizing
  func nextPowerOfTwo(n : Nat) : Nat {
    if (n <= 1) { return 2 };
    var power = 2;
    while (power < n) {
      power := power * 2;
    };
    power
  };

  private func countAdmins() : Nat { adminPrincipals.size() };

  private func hasAdminFlag(a : Address) : Bool {
    for (x in adminPrincipals.vals()) {
      if (Text.equal(x, a)) { return true };
    };
    false
  };

  private func grantAdminFlag(a : Address) {
    if (hasAdminFlag(a)) { return };
    adminPrincipals := Array.append(adminPrincipals, [a]);
  };

  private func revokeAdminFlag(a : Address) {
    adminPrincipals := Array.filter<Address>(adminPrincipals, func(x) {
      not Text.equal(x, a)
    });
  };

  /**
   * Grant or revoke the on-chain admin flag for `target`.
   * Only an existing admin (msg.caller) may change flags.
   * Bootstrap: if no admins exist yet, any caller may grant the first admin.
   * Recovery controller (deploy identity) may always grant/revoke.
   * Cannot revoke the last remaining admin (unless recovery).
   */
  public shared({ caller }) func setAdmin(target : Address, flag : Bool) : async Bool {
    if (Text.size(target) == 0) { return false };
    let me = Principal.toText(caller);
    let iAmAdmin = hasAdminFlag(me);
    let iAmRecovery = Principal.equal(caller, adminRecoveryPrincipal);
    let nAdmins = countAdmins();
    if (not iAmAdmin and not iAmRecovery) {
      if (nAdmins > 0) { return false };
      if (not flag) { return false };
    };
    if (not flag) {
      let targetIsAdmin = hasAdminFlag(target);
      if (targetIsAdmin and nAdmins <= 1 and not iAmRecovery) {
        return false;
      };
      revokeAdminFlag(target);
      return true;
    };
    grantAdminFlag(target);
    true
  };

  /// All addresses currently holding the on-chain admin flag.
  public query func listAdmins() : async [Address] {
    adminPrincipals
  };
  
  // Token management functions
  public shared({ caller = msgCaller }) func addSupportedToken(
    caller : Address,
    tokenId : Text,
    name : Text,
    symbol : Text,
    decimals : Nat8,
    ledgerCanister : Text,
    fee : Nat
  ) : async Bool {
    // Only admin can add new tokens
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
      let ledgerPrincipal = Principal.fromText(ledgerCanister);
      supportedTokens.put(tokenId, { name = name; symbol = symbol; decimals = decimals; ledger = ledgerPrincipal; fee = fee });
      true
    } else { false }
  };
  
  public shared({ caller = msgCaller }) func removeSupportedToken(caller : Address, tokenId : Text) : async Bool {
    // Only admin can remove tokens
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
        supportedTokens.delete(tokenId);
        true
      } else { false }
  };
  
  public query func getSupportedTokens() : async [(Text, TokenInfo)] {
    var result : [(Text, TokenInfo)] = [];
    for ((tokenId, info) in supportedTokens.entries()) {
      result := Array.append<(Text, TokenInfo)>(result, [(tokenId, info)]);
    };
    result
  };

  func hexDecode(hex : Text) : [Nat8] {
    if (Text.size(hex) % 2 != 0) { return [] }; // Invalid hex
    var result : [Nat8] = [];
    let hexChars = Text.toArray(hex);
    var i = 0;
    while (i < hexChars.size()) {
      let high = switch (hexChars[i]) {
        case '0' 0; case '1' 1; case '2' 2; case '3' 3; case '4' 4;
        case '5' 5; case '6' 6; case '7' 7; case '8' 8; case '9' 9;
        case 'a' 10; case 'b' 11; case 'c' 12; case 'd' 13; case 'e' 14; case 'f' 15;
        case 'A' 10; case 'B' 11; case 'C' 12; case 'D' 13; case 'E' 14; case 'F' 15;
        case _ 0;
      };
      let low = if (i + 1 < hexChars.size()) {
        switch (hexChars[i + 1]) {
          case '0' 0; case '1' 1; case '2' 2; case '3' 3; case '4' 4;
          case '5' 5; case '6' 6; case '7' 7; case '8' 8; case '9' 9;
          case 'a' 10; case 'b' 11; case 'c' 12; case 'd' 13; case 'e' 14; case 'f' 15;
          case 'A' 10; case 'B' 11; case 'C' 12; case 'D' 13; case 'E' 14; case 'F' 15;
          case _ 0;
        }
      } else { 0 };
      result := Array.append<Nat8>(result, [Nat8.fromNat(high * 16 + low)]);
      i := i + 2;
    };
    result
  };
  
  public query func getTokenInfo(tokenId : Text) : async ?TokenInfo {
    supportedTokens.get(tokenId)
  };

  // Treasury management functions
  func recordTreasuryTransaction(
    transactionType : {
      #Deposit; #Withdrawal; #RakeCollection; #PrizeDistribution; #PlatformFee; #TreasuryAllocation;
    },
    tokenType : Text,
    amount : Nat,
    fromAddress : ?Text,
    toAddress : ?Text,
    challengeId : ?ChallengeId,
    tournamentId : ?TournamentId,
    description : Text
  ) : Text {
    let txId = "tx_" # Nat64.toText(Nat64.fromNat(Int.abs(Time.now()))) # "_" # Nat.toText(treasuryTransactionList.size());
    let transaction : TreasuryTransaction = {
      id = txId;
      timestamp = Nat64.fromNat(Int.abs(Time.now()));
      transactionType = transactionType;
      tokenType = tokenType;
      amount = amount;
      fromAddress = fromAddress;
      toAddress = toAddress;
      challengeId = challengeId;
      tournamentId = tournamentId;
      description = description;
    };
    treasuryTransactions.put(txId, transaction);
    treasuryTransactionList.add(transaction);
    txId
  };

  public query func getTreasuryTransactions(
    limit : ?Nat,
    offset : ?Nat,
    tokenType : ?Text,
    transactionType : ?{
      #Deposit; #Withdrawal; #RakeCollection; #PrizeDistribution; #PlatformFee; #TreasuryAllocation;
    }
  ) : async [TreasuryTransaction] {
    var result : [TreasuryTransaction] = [];
    let start = switch (offset) { case (?o) o; case null 0 };
    let max = switch (limit) { case (?l) l; case null 100 };
    var count = 0;
    var added = 0;
    
    for (tx in treasuryTransactionList.vals()) {
      if (count >= start and added < max) {
        let matchesToken = switch (tokenType) {
          case (?t) tx.tokenType == t;
          case null true;
        };
        let matchesType = switch (transactionType) {
          case (?tt) tx.transactionType == tt;
          case null true;
        };
        
        if (matchesToken and matchesType) {
          result := Array.append<TreasuryTransaction>(result, [tx]);
          added := added + 1;
        };
      };
      count := count + 1;
    };
    result
  };

  public query func getTreasuryBalance(tokenType : Text) : async Nat {
    var balance = 0;
    for (tx in treasuryTransactionList.vals()) {
      if (tx.tokenType == tokenType) {
        switch (tx.transactionType) {
          case (#Deposit) balance := balance + tx.amount;
          case (#RakeCollection) balance := balance + tx.amount;
          case (#Withdrawal) balance := balance - tx.amount;
          case (#PrizeDistribution) balance := balance - tx.amount;
          case (#PlatformFee) balance := balance + tx.amount;
          case (#TreasuryAllocation) balance := balance + tx.amount;
        }
      }
    };
    balance
  };

  public query func getTreasurySummary() : async [(Text, Nat)] {
    var summary : [(Text, Nat)] = [];
    // WICP is now the primary token, listed first
    let tokens = ["WICP", "ICP", "ckBTC", "ckETH", "XTC"];
    
    for (token in tokens.vals()) {
      var balance = 0;
      for (tx in treasuryTransactionList.vals()) {
        if (tx.tokenType == token) {
          switch (tx.transactionType) {
            case (#Deposit) balance := balance + tx.amount;
            case (#RakeCollection) balance := balance + tx.amount;
            case (#Withdrawal) balance := balance - tx.amount;
            case (#PrizeDistribution) balance := balance - tx.amount;
            case (#PlatformFee) balance := balance + tx.amount;
            case (#TreasuryAllocation) balance := balance + tx.amount;
          }
        }
      };
      if (balance > 0) {
        summary := Array.append<(Text, Nat)>(summary, [(token, balance)]);
      }
    };
    summary
  };

  // Immutable Treasury Pattern - Core Functions
  
  // Public donation function - anyone can donate to treasury
  public func donate(tokenType : Text, amount : Nat, donor : Address, description : Text) : async Bool {
    // Verify token is supported
    if (not isTokenSupported(tokenType)) { return false };
    
    // Record the donation transaction
    let txId = recordTreasuryTransaction(
      #Deposit,
      tokenType,
      amount,
      ?donor,
      null,
      null,
      null,
      description
    );
    
    // Log the donation
    Debug.print("Treasury donation recorded: " # txId # " from " # donor # " amount: " # Nat.toText(amount) # " " # tokenType);
    true
  };

  // Cycle allocation - only Factory principal can allocate cycles to escrows
  public func allocateCycles(caller : Principal, escrowId : Text, cycles : Nat) : async Bool {
    // Verify caller is the Factory canister
    if (Principal.toText(caller) != Principal.toText(Principal.fromActor(Gamerholic))) {
      return false;
    };
    
    // Record the cycle allocation as a treasury transaction
    let txId = recordTreasuryTransaction(
      #TreasuryAllocation,
      "Cycles",
      cycles,
      null,
      ?escrowId,
      null,
      null,
      "Cycle allocation to escrow " # escrowId
    );
    
    Debug.print("Cycle allocation recorded: " # txId # " to escrow " # escrowId # " amount: " # Nat.toText(cycles));
    true
  };

  // Free tournament allocation - only Factory principal can allocate funds
  public func allocateFreeTournamentFunds(caller : Principal, tournamentId : Text, amount : Nat, tokenType : Text) : async Bool {
    // Verify token is supported
    if (not isTokenSupported(tokenType)) { return false };
    
    // Verify caller is the Factory canister
    if (Principal.toText(caller) != Principal.toText(Principal.fromActor(Gamerholic))) {
      return false;
    };
    
    // Check free tournament cap (≤10% of current treasury balance)
    let currentBalance = await getTreasuryBalance(tokenType);
    let maxAllocation = currentBalance / 10; // 10% cap
    
    if (amount > maxAllocation) {
      return false;
    };
    
    // Record the allocation transaction
    let txId = recordTreasuryTransaction(
      #TreasuryAllocation,
      tokenType,
      amount,
      null,
      null,
      null,
      ?tournamentId,
      "Free tournament allocation to " # tournamentId
    );
    
    Debug.print("Free tournament allocation recorded: " # txId # " to tournament " # tournamentId # " amount: " # Nat.toText(amount) # " " # tokenType);
    true
  };

  // Get free tournament allocation limit for a token
  public func getFreeTournamentAllocationLimit(tokenType : Text) : async Nat {
    // Default to WICP if no token specified
    let token = if (tokenType == "") { "WICP" } else { tokenType };
    let currentBalance = await getTreasuryBalance(token);
    currentBalance / 10
  };

  // Get current free tournament allocation usage
  public query func getCurrentFreeTournamentAllocation(tokenType : Text) : async Nat {
    var allocation = 0;
    for (tx in treasuryTransactionList.vals()) {
      if (tx.tokenType == tokenType and tx.transactionType == #TreasuryAllocation) {
        allocation := allocation + tx.amount;
      }
    };
    allocation
  };
  
  // Moderator management
  public func appointModerator(caller : Address, a : Address, role : ModeratorRole) : async Bool {
    // Only AdminMod can appoint other moderators
    let hasPermission = switch (moderators.get(caller)) {
      case (?mod) { mod.role == #AdminMod };
      case null false;
    };
    
    if (not hasPermission) { return false };
    
    let now = Nat64.fromNat(Int.abs(Time.now()));
    let newMod : Moderator = {
      wallet = a;
      role = role;
      appointedAt = now;
      gamesRefereed = 0;
      disputesResolved = 0;
      upvotesReceived = 0;
      lastPromotion = now;
    };
    
    moderators.put(a, newMod);
    true
  };

  // Allow any user to apply as BaseReferee
  public func applyBaseReferee(a : Address) : async Bool {
    switch (moderators.get(a)) {
      case (?_) { true }; // already a moderator
      case null {
        let now = Nat64.fromNat(Int.abs(Time.now()));
        let newMod : Moderator = {
          wallet = a;
          role = #BaseReferee;
          appointedAt = now;
          gamesRefereed = 0;
          disputesResolved = 0;
          upvotesReceived = 0;
          lastPromotion = now;
        };
        moderators.put(a, newMod);
        true
      }
    }
  };

  public query func getModerator(a : Address) : async ?Moderator { moderators.get(a) };
  public query func listModerators() : async [Moderator] { Iter.toArray(moderators.vals()) };
  public query func getMod(a : Address) : async ?Moderator { moderators.get(a) };
  public query func isMod(a : Address) : async Bool {
    switch (moderators.get(a)) { case (?_) true; case null false }
  };
  public query func isAdmin(a : Address) : async Bool {
    let byRole = switch (moderators.get(a)) { case (?m) { m.role == #AdminMod }; case null false };
    let byFlag = hasAdminFlag(a);
    byRole or byFlag
  };
  
  public func promoteModerator(caller : Address, a : Address) : async Bool {
    switch (moderators.get(caller)) {
      case (?callerMod) {
        if (callerMod.role != #AdminMod) { return false };
        switch (moderators.get(a)) {
          case (?mod) {
            let now = Nat64.fromNat(Int.abs(Time.now()));
            let newRole = switch (mod.role) {
              case (#BaseReferee) #VettedMod;
              case (#VettedMod) #SuperMod;
              case (#SuperMod) #AdminMod;
              case (#AdminMod) #AdminMod; // Already at highest level
            };
            let updatedMod = { mod with role = newRole; lastPromotion = now };
            moderators.put(a, updatedMod);
            true
          };
          case null false;
        }
      };
      case _ false;
    }
  };

  // Policy getters/setters
  public query func platformFeeRate_() : async Nat { platformFeeRate };
  public query func minimumEntryFee_() : async Nat { minimumEntryFee };
  public query func feeRecipient_() : async Address { feeRecipient };
  public query func getArcadePlatformFeeBps() : async Nat { arcadePlatformFeeBps };
  public query func getArcadeSubmitFeeE8s() : async Nat { arcadeSubmitFeeE8s };
  /// CBL player collection label (Dexsta Lead Label name or numeric id). "" = demo mode.
  public query func getCblPlayerLabel() : async Text { cblPlayerLabel };
  /// Paid-insert policy for the CBL cabinet: USD price, ICP/USD rate, derived ICP e8s.
  public query func getCblInsertPolicy() : async {
    usdMicros : Nat;
    icpUsdMicros : Nat;
    feeE8s : Nat;
    paused : Bool;
  } {
    {
      usdMicros = arcadeInsertUsdMicros;
      icpUsdMicros = arcadeIcpUsdMicros;
      feeE8s = cblInsertFeeE8s();
      paused = (arcadeInsertUsdMicros == 0 or arcadeIcpUsdMicros == 0);
    }
  };
  public query func getHeadsUpPlatformFeeBps() : async Nat { headsUpPlatformFeeBps };
  public query func getTournamentPlatformFeeBps() : async Nat { tournamentPlatformFeeBps };
  public query func getPlatformXftId() : async Nat { platformXftId };
  public query func getPlatformBagPrincipal() : async Text {
    switch (platformBagPrincipal) {
      case (?p) { Principal.toText(p) };
      case null { "" };
    }
  };
  /// Live platform payout principal (ICP destination for the non-bag share of platform fees).
  public query func getPlatformFeePrincipal() : async Text {
    Principal.toText(platformFeePrincipal)
  };

  /// Legacy: sets tournament platform rate as whole %. Also updates tournamentPlatformFeeBps.
  public shared({ caller = msgCaller }) func setPlatformFeeRate(caller : Address, r : Nat) : async Bool {
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
        if (r > 20) { return false };
        platformFeeRate := r;
        tournamentPlatformFeeBps := r * 100;
        true
    } else { false }
  };

  /// Admin: heads-up (1v1) platform fee in bps of pot. Cap 2000 (20%). Default 1000 = 10%.
  public shared({ caller = msgCaller }) func setHeadsUpPlatformFeeBps(caller : Address, bps : Nat) : async Bool {
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
        if (bps > 2000) { return false };
        headsUpPlatformFeeBps := bps;
        true
    } else { false }
  };

  /// Admin: tournament/room platform fee in bps of pot. Cap 2000 (20%). Default 500 = 5%.
  /// Keeps legacy platformFeeRate in sync (bps / 100, truncated).
  public shared({ caller = msgCaller }) func setTournamentPlatformFeeBps(caller : Address, bps : Nat) : async Bool {
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
        if (bps > 2000) { return false };
        tournamentPlatformFeeBps := bps;
        platformFeeRate := bps / 100;
        true
    } else { false }
  };

  /// Admin sets arcade platform cut (basis points of play fee). Cap 2000 (20%).
  public shared({ caller = msgCaller }) func setArcadePlatformFeeBps(caller : Address, bps : Nat) : async Bool {
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
        if (bps > 2000) { return false };
        arcadePlatformFeeBps := bps;
        true
    } else { false }
  };

  /// Admin sets flat ICP fee (e8s) charged when a creator submits a cabinet for testing.
  /// Cap 10 ICP (1_000_000_000 e8s). Set 0 to allow free submissions.
  public shared({ caller = msgCaller }) func setArcadeSubmitFeeE8s(caller : Address, e8s : Nat) : async Bool {
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
        if (e8s > 1_000_000_000) { return false };
        arcadeSubmitFeeE8s := e8s;
        true
    } else { false }
  };

  /// Admin sets the paid-insert price in USD micros (1_000_000 = $1.00).
  /// Cap $10. 0 pauses paid inserts without clearing the ICP/USD rate.
  public shared({ caller = msgCaller }) func setArcadeInsertUsdMicros(caller : Address, usdMicros : Nat) : async Bool {
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
        if (usdMicros > 10_000_000) { return false };
        arcadeInsertUsdMicros := usdMicros;
        true
    } else { false }
  };

  /// Admin sets the CBL player collection: a Dexsta Lead Label name (or its
  /// numeric id as text). Empty switches the cabinet to demo mode.
  public shared({ caller = msgCaller }) func setCblPlayerLabel(caller : Address, name : Text) : async Bool {
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
        if (Text.size(name) > 64) { return false };
        cblPlayerLabel := name;
        true
    } else { false }
  };

  /// Admin sets the ICP/USD reference rate in micros (USD per 1 ICP).
  /// Bounds $0.001–$1,000 so a fat-fingered rate cannot mint a 0-fee or 1,000-ICP insert.
  /// 0 pauses paid inserts.
  public shared({ caller = msgCaller }) func setArcadeIcpUsdMicros(caller : Address, icpUsdMicros : Nat) : async Bool {
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
        if (icpUsdMicros != 0
            and (icpUsdMicros < 1_000 or icpUsdMicros > 1_000_000_000)) {
          return false
        };
        arcadeIcpUsdMicros := icpUsdMicros;
        true
    } else { false }
  };

  /// Admin-only: Dexsta XFT id for platform fee bag split. 0 clears bag (100% platform wallet).
  /// When > 0, resolves bag via bag_factory.getBag and caches principal; 50% of platform fees go to bag.
  public shared({ caller = msgCaller }) func setPlatformXftId(caller : Address, xftId : Nat) : async {
    ok : Bool;
    err : Text;
    bag : Text;
  } {
    if (not (hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
      return { ok = false; err = "Admin only"; bag = "" };
    };
    if (xftId == 0) {
      platformXftId := 0;
      platformBagPrincipal := null;
      return { ok = true; err = ""; bag = "" };
    };
    try {
      let factory : DexstaBagFactory = actor (Principal.toText(dexstaBagFactory));
      let bagOpt = await factory.getBag(xftId, dexstaXftContract);
      switch (bagOpt) {
        case (?bag) {
          platformXftId := xftId;
          platformBagPrincipal := ?bag;
          { ok = true; err = ""; bag = Principal.toText(bag) }
        };
        case null {
          { ok = false; err = "No bag for that XFT id (mint/create bag on Dexsta first)"; bag = "" }
        };
      };
    } catch (_) {
      { ok = false; err = "bag_factory lookup failed"; bag = "" }
    }
  };

  public shared({ caller = msgCaller }) func setMinimumEntryFee(caller : Address, f : Nat) : async Bool {
    if ((hasAdminFlag(caller) and isAdminCaller(msgCaller))) { minimumEntryFee := f; true } else { false }
  };
  public shared({ caller = msgCaller }) func setFeeRecipient(caller : Address, a : Address) : async Bool {
    if (not (hasAdminFlag(caller) and isAdminCaller(msgCaller))) { return false };
    let t = Text.trim(a, #text " ");
    if (Text.size(t) == 0) { return false };
    try {
      let p = Principal.fromText(t);
      if (Principal.isAnonymous(p)) { return false };
      platformFeePrincipal := p;
      feeRecipient := t;
      true
    } catch (_) {
      // Keep legacy text even if not a principal (display only)
      feeRecipient := t;
      true
    }
  };

  /// Admin: set platform ICP payout principal (must be valid principal text).
  public shared({ caller = msgCaller }) func setPlatformFeePrincipal(caller : Address, principalText : Text) : async {
    ok : Bool;
    err : Text;
  } {
    if (not (hasAdminFlag(caller) and isAdminCaller(msgCaller))) {
      return { ok = false; err = "Admin only" };
    };
    let t = Text.trim(principalText, #text " ");
    if (Text.size(t) == 0) {
      return { ok = false; err = "Empty principal" };
    };
    try {
      let p = Principal.fromText(t);
      if (Principal.isAnonymous(p)) {
        return { ok = false; err = "Anonymous principal not allowed" };
      };
      platformFeePrincipal := p;
      feeRecipient := t;
      { ok = true; err = "" }
    } catch (_) {
      { ok = false; err = "Invalid principal text" }
    }
  };

  // Games & Rules
  public func addGame(gameId : Text, name : Text, description : Text, category : Text, creator : Address) : async Bool {
    // Check if game already exists
    switch (games.get(gameId)) {
      case (?_) { return false }; // Game already exists
      case null {};
    };
    
    let now = Nat64.fromNat(Int.abs(Time.now()));
    games.put(gameId, true);
    gameMetadata.put(gameId, { name = name; description = description; category = category; createdBy = creator; createdAt = now });
    gameModerators.put(gameId, [creator]); // Creator becomes first moderator
    true
  };
  
  public func addOfficialGame(gameId : Text, name : Text, description : Text, category : Text, creator : Address) : async Bool {
    // Only SuperMod or AdminMod can add official games
    let hasPermission = switch (moderators.get(creator)) {
      case (?mod) {
        switch (mod.role) {
          case (#SuperMod) true;
          case (#AdminMod) true;
          case _ false;
        }
      };
      case null false;
    };
    
    if (not hasPermission) { return false };
    
    let success = await addGame(gameId, name, description, category, creator);
    if (success) {
      officialGames.put(gameId, true);
    };
    success
  };
  
  public query func listGames() : async [(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })] { 
    var result : [(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })] = [];
    for (gameId in games.keys()) {
      switch (gameMetadata.get(gameId)) {
        case (?metadata) { result := Array.append<(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })>(result, [(gameId, metadata)]) };
        case null {};
      }
    };
    result
  };
  
  public query func listOfficialGames() : async [(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })] {
    var result : [(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })] = [];
    for (gameId in officialGames.keys()) {
      switch (gameMetadata.get(gameId)) {
        case (?metadata) { result := Array.append<(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })>(result, [(gameId, metadata)]) };
        case null {};
      }
    };
    result
  };
  
  public query func getGameInfo(gameId : Text) : async ?{ name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 } {
    gameMetadata.get(gameId)
  };
  
  public func assignGameModerator(gameId : Text, moderator : Address, assigner : Address) : async Bool {
    // Check if assigner has permission (game creator or admin mod)
    let hasPermission = switch (gameMetadata.get(gameId)) {
      case (?metadata) {
        if (metadata.createdBy == assigner) { true } else {
          switch (moderators.get(assigner)) {
            case (?mod) { mod.role == #AdminMod };
            case null false;
          }
        }
      };
      case null false;
    };
    
    if (not hasPermission) { return false };
    
    switch (gameModerators.get(gameId)) {
      case (?currentModerators) {
        // Check if moderator is already assigned
        var found = false;
        for (m in currentModerators.vals()) {
          if (m == moderator) { found := true };
        };
        if (found) { return false };
        
        let updatedModerators = Array.append<Address>(currentModerators, [moderator]);
        gameModerators.put(gameId, updatedModerators);
        true
      };
      case null {
        gameModerators.put(gameId, [moderator]);
        true
      };
    }
  };
  
  public query func getGameModerators(gameId : Text) : async [Address] {
    switch (gameModerators.get(gameId)) { case (?xs) xs; case null [] }
  };

  public func addPresetRules(gameId : Text, title : Text, settings : Text, creator : Address) : async ?Nat {
    // Check if creator is a game moderator or has appropriate role
    let isGameModerator = switch (gameModerators.get(gameId)) {
      case (?moderators) {
        var found = false;
        for (m in moderators.vals()) {
          if (m == creator) { found := true }
        };
        found
      };
      case null false;
    };
    
    let hasGlobalRole = switch (moderators.get(creator)) {
      case (?mod) {
        switch (mod.role) {
          case (#VettedMod) true;
          case (#SuperMod) true;
          case (#AdminMod) true;
          case _ false;
        }
      };
      case null false;
    };
    
    if (not isGameModerator and not hasGlobalRole) { return null };
    
    let current = switch (rulesByGame.get(gameId)) { case (?xs) xs; case null [] };
    let rid : Nat = Int.abs(Time.now());
    let rs : Ruleset = { id = rid; title = title; settings = settings; votes = 0; official = false };
    rulesByGame.put(gameId, Array.append<Ruleset>(current, [rs]));
    ?rid
  };
  public func upvoteRules(gameId : Text, rulesetId : Nat, voter : Address) : async Bool {
    // Check if voter is a game moderator or has appropriate role
    let isGameModerator = switch (gameModerators.get(gameId)) {
      case (?moderators) {
        var found = false;
        for (m in moderators.vals()) {
          if (m == voter) { found := true }
        };
        found
      };
      case null false;
    };
    
    let hasGlobalRole = switch (moderators.get(voter)) {
      case (?mod) {
        switch (mod.role) {
          case (#BaseReferee) true;
          case (#VettedMod) true;
          case (#SuperMod) true;
          case (#AdminMod) true;
        }
      };
      case null false;
    };
    
    if (not isGameModerator and not hasGlobalRole) { return false };
    
    let current = switch (rulesByGame.get(gameId)) { case (?xs) xs; case null [] };
    var changed : Bool = false;
    let updated = Array.map<Ruleset, Ruleset>(current, func (r : Ruleset) : Ruleset {
      if (r.id == rulesetId) { changed := true; { id = r.id; title = r.title; settings = r.settings; votes = r.votes + 1; official = r.official } } else { r }
    });
    if (changed) { rulesByGame.put(gameId, updated); };
    changed
  };
  
  public func setOfficialRules(gameId : Text, rulesetId : Nat, setter : Address) : async Bool {
    // Only SuperMod or AdminMod can set official rules
    let hasPermission = switch (moderators.get(setter)) {
      case (?mod) {
        switch (mod.role) {
          case (#SuperMod) true;
          case (#AdminMod) true;
          case _ false;
        }
      };
      case null false;
    };
    
    if (not hasPermission) { return false };
    
    let current = switch (rulesByGame.get(gameId)) { case (?xs) xs; case null [] };
    var changed : Bool = false;
    let updated = Array.map<Ruleset, Ruleset>(current, func (r : Ruleset) : Ruleset {
      let isOfficial = r.id == rulesetId;
      if (isOfficial) { changed := true }; { id = r.id; title = r.title; settings = r.settings; votes = r.votes; official = isOfficial }
    });
    if (changed) { rulesByGame.put(gameId, updated) };
    changed
  };
  
  public func removeRuleset(gameId : Text, rulesetId : Nat, remover : Address) : async Bool {
    // Check if remover has permission (game moderator or admin mod)
    let hasPermission = switch (gameModerators.get(gameId)) {
      case (?moderators) {
        var found = false;
        for (m in moderators.vals()) {
          if (m == remover) { found := true }
        };
        found
      };
      case null false;
    };
    
    let isAdmin = switch (moderators.get(remover)) {
      case (?mod) { mod.role == #AdminMod };
      case null false;
    };
    
    if (not hasPermission and not isAdmin) { return false };
    
    let current = switch (rulesByGame.get(gameId)) { case (?xs) xs; case null [] };
    var newRules : [Ruleset] = [];
    var removed = false;
    
    for (rule in current.vals()) {
      if (rule.id != rulesetId) {
        newRules := Array.append<Ruleset>(newRules, [rule]);
      } else {
        removed := true;
      }
    };
    
    if (removed) {
      rulesByGame.put(gameId, newRules);
    };
    removed
  };
  public query func listRules(gameId : Text) : async [Ruleset] { switch (rulesByGame.get(gameId)) { case (?xs) xs; case null [] } };
  
  public query func getOfficialRuleset(gameId : Text) : async ?Ruleset {
    switch (rulesByGame.get(gameId)) {
      case (?rules) {
        var officialRule : ?Ruleset = null;
        for (rule in rules.vals()) {
          if (rule.official) {
            officialRule := ?rule;
            return officialRule;
          }
        };
        officialRule
      };
      case null null;
    }
  };
  
  public query func getTopVotedRuleset(gameId : Text) : async ?Ruleset {
    switch (rulesByGame.get(gameId)) {
      case (?rules) {
        if (rules.size() == 0) { return null };
        var topRule = rules[0];
        for (rule in rules.vals()) {
          if (rule.votes > topRule.votes) {
            topRule := rule;
          }
        };
        ?topRule
      };
      case null null;
    }
  };
  
  public func autoPromoteTopRuleset(gameId : Text, promoter : Address) : async Bool {
    // Only SuperMod or AdminMod can auto-promote
    let hasPermission = switch (moderators.get(promoter)) {
      case (?mod) {
        switch (mod.role) {
          case (#SuperMod) true;
          case (#AdminMod) true;
          case _ false;
        }
      };
      case null false;
    };
    
    if (not hasPermission) { return false };
    
    // Get top voted ruleset synchronously
    let rules = switch (rulesByGame.get(gameId)) {
      case (?rs) rs;
      case null return false;
    };
    
    if (rules.size() == 0) { return false };
    var topRule = rules[0];
    for (rule in rules.vals()) {
      if (rule.votes > topRule.votes) {
        topRule := rule;
      }
    };
    
    if (topRule.votes >= 5) { // Minimum 5 votes to auto-promote
      await setOfficialRules(gameId, topRule.id, promoter)
    } else {
      false
    }
  };

  // Enhanced Ruleset Voting Functions
  public func downvoteRules(gameId : Text, rulesetId : Nat, voter : Address) : async Bool {
    // Check if voter is a game moderator or has appropriate role
    let isGameModerator = switch (gameModerators.get(gameId)) {
      case (?moderators) {
        var found = false;
        for (m in moderators.vals()) {
          if (m == voter) { found := true }
        };
        found
      };
      case null false;
    };
    
    let hasGlobalRole = switch (moderators.get(voter)) {
      case (?mod) {
        switch (mod.role) {
          case (#BaseReferee) true;
          case (#VettedMod) true;
          case (#SuperMod) true;
          case (#AdminMod) true;
        }
      };
      case null false;
    };
    
    if (not isGameModerator and not hasGlobalRole) { return false };
    
    let current = switch (rulesByGame.get(gameId)) { case (?xs) xs; case null [] };
    var changed : Bool = false;
    let updated = Array.map<Ruleset, Ruleset>(current, func (r : Ruleset) : Ruleset {
      if (r.id == rulesetId and r.votes > 0) { changed := true; { id = r.id; title = r.title; settings = r.settings; votes = r.votes - 1; official = r.official } } else { r }
    });
    if (changed) { rulesByGame.put(gameId, updated); };
    changed
  };

  public func getRulesetVotes(gameId : Text, rulesetId : Nat) : async ?Nat {
    switch (rulesByGame.get(gameId)) {
      case (?rules) {
        for (rule in rules.vals()) {
          if (rule.id == rulesetId) { return ?rule.votes }
        };
        null
      };
      case null null;
    }
  };

  public func getGameRulesSummary(gameId : Text) : async ?{
    totalRulesets : Nat;
    officialRuleset : ?Ruleset;
    topVotedRuleset : ?Ruleset;
    totalVotes : Nat;
  } {
    let rules = switch (rulesByGame.get(gameId)) { case (?xs) xs; case null [] };
    if (rules.size() == 0) { return ?{ totalRulesets = 0; officialRuleset = null; topVotedRuleset = null; totalVotes = 0 } };
    
    var officialRule : ?Ruleset = null;
    var topVotedRule : ?Ruleset = null;
    var totalVotes = 0;
    
    for (rule in rules.vals()) {
      totalVotes := totalVotes + rule.votes;
      if (rule.official) { officialRule := ?rule };
      switch (topVotedRule) {
        case null { topVotedRule := ?rule };
        case (?current) { if (rule.votes > current.votes) { topVotedRule := ?rule } };
      };
    };
    
    ?{
      totalRulesets = rules.size();
      officialRuleset = officialRule;
      topVotedRuleset = topVotedRule;
      totalVotes = totalVotes;
    }
  };

  // Daily minimum bet per game
  public func setDailyMinBet(gameId : Text, amount : Nat, caller : Address) : async Bool {
    let now = Nat64.fromNat(Int.abs(Time.now()));
    let last : Nat64 = switch (lastMinBetUpdate.get(gameId)) { case (?t) t; case null Nat64.fromNat(0) };
    let dayInSeconds : Nat64 = 86400;
    
    // Can only update once per day
    if (now < last + dayInSeconds) { return false };
    
    // Check if caller is SuperMod or AdminMod
    switch (moderators.get(caller)) {
      case (?mod) {
        switch (mod.role) {
          case (#SuperMod) {
            minBetByGame.put(gameId, amount);
            lastMinBetUpdate.put(gameId, now);
            true
          };
          case (#AdminMod) {
            minBetByGame.put(gameId, amount);
            lastMinBetUpdate.put(gameId, now);
            true
          };
          case _ false;
        }
      };
      case null false;
    }
  };
  public query func getDailyMinBet(gameId : Text) : async Nat { switch (minBetByGame.get(gameId)) { case (?a) a; case null 0 } };

  // Enhanced Game Management Functions
  public func updateGameMetadata(gameId : Text, name : Text, description : Text, category : Text, updater : Address) : async Bool {
    // Check if updater has permission (game moderator or admin mod)
    let hasPermission = switch (gameModerators.get(gameId)) {
      case (?moderators) {
        var found = false;
        for (m in moderators.vals()) {
          if (m == updater) { found := true }
        };
        found
      };
      case null false;
    };
    
    let isAdmin = switch (moderators.get(updater)) {
      case (?mod) { mod.role == #AdminMod };
      case null false;
    };
    
    if (not hasPermission and not isAdmin) { return false };
    
    switch (gameMetadata.get(gameId)) {
      case (?currentMetadata) {
        let updatedMetadata = { currentMetadata with name = name; description = description; category = category };
        gameMetadata.put(gameId, updatedMetadata);
        true
      };
      case null false;
    }
  };

  public func addGameModerator(gameId : Text, moderator : Address, adder : Address) : async Bool {
    // Check if adder has permission (game moderator or admin mod)
    let hasPermission = switch (gameModerators.get(gameId)) {
      case (?moderators) {
        var found = false;
        for (m in moderators.vals()) {
          if (m == adder) { found := true }
        };
        found
      };
      case null false;
    };
    
    let isAdmin = switch (moderators.get(adder)) {
      case (?mod) { mod.role == #AdminMod };
      case null false;
    };
    
    if (not hasPermission and not isAdmin) { return false };
    
    switch (gameModerators.get(gameId)) {
      case (?currentModerators) {
        // Check if moderator is already assigned
        var found = false;
        for (m in currentModerators.vals()) {
          if (m == moderator) { found := true }
        };
        if (found) { return false };
        
        let updatedModerators = Array.append<Address>(currentModerators, [moderator]);
        gameModerators.put(gameId, updatedModerators);
        true
      };
      case null {
        gameModerators.put(gameId, [moderator]);
        true
      };
    }
  };

  public func removeGameModerator(gameId : Text, moderator : Address, remover : Address) : async Bool {
    // Check if remover has permission (game moderator or admin mod)
    let hasPermission = switch (gameModerators.get(gameId)) {
      case (?moderators) {
        var found = false;
        for (m in moderators.vals()) {
          if (m == remover) { found := true }
        };
        found
      };
      case null false;
    };
    
    let isAdmin = switch (moderators.get(remover)) {
      case (?mod) { mod.role == #AdminMod };
      case null false;
    };
    
    if (not hasPermission and not isAdmin) { return false };
    
    switch (gameModerators.get(gameId)) {
      case (?currentModerators) {
        var newModerators : [Address] = [];
        var removed = false;
        
        for (m in currentModerators.vals()) {
          if (m != moderator) {
            newModerators := Array.append<Address>(newModerators, [m]);
          } else {
            removed := true;
          }
        };
        
        if (removed) {
          gameModerators.put(gameId, newModerators);
        };
        removed
      };
      case null false;
    }
  };

  public query func getGameDetails(gameId : Text) : async ?{
    metadata : { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 };
    moderators : [Address];
    rules : [Ruleset];
    isOfficial : Bool;
  } {
    switch (gameMetadata.get(gameId)) {
      case (?metadata) {
        let moderators = switch (gameModerators.get(gameId)) { case (?xs) xs; case null [] };
        let rules = switch (rulesByGame.get(gameId)) { case (?xs) xs; case null [] };
        let isOfficial = switch (officialGames.get(gameId)) { case (?o) o; case null false };
        ?{
          metadata = metadata;
          moderators = moderators;
          rules = rules;
          isOfficial = isOfficial;
        }
      };
      case null null;
    }
  };

  // Penalties
  public func penalizeUser(a : Address, days : Nat, multiplier : Nat) : async Bool {
    let until = Nat64.fromNat(Int.abs(Time.now()));
    let extend = Nat64.fromNat(Int.abs(days * 24 * 3600));
    penalties.put(a, { surchargeUntil = until + extend; multiplier = multiplier });
    true
  };
  public query func getPenalty(a : Address) : async ?Penalty { penalties.get(a) };

  // Tournaments
  public shared({ caller }) func createTournament(creator : Address, entryFee : Nat, payToken : Text, maxParticipants : Nat, xftToJoin : Nat, isFFA : Bool, gameType : Text, metadata : Text) : async TournamentId {
    await createTournamentEx(creator, entryFee, payToken, maxParticipants, xftToJoin, isFFA, gameType, metadata, gameType, "PC", 0, false, "", 200, false, "")
  };

  /// Extended tournament create: title, console, schedule (ns), betable, marketId, hostFeeBps, teamEntry, streamUrl
  public shared({ caller }) func createTournamentEx(
    creator : Address,
    entryFee : Nat,
    payToken : Text,
    maxParticipants : Nat,
    xftToJoin : Nat,
    isFFA : Bool,
    gameType : Text,
    metadata : Text,
    title : Text,
    console : Text,
    scheduledAt : Nat64,
    betable : Bool,
    marketId : Text,
    hostFeeBps : Nat,
    teamEntry : Bool,
    streamUrl : Text,
  ) : async TournamentId {
    let id : TournamentId = "tour-" # Nat.toText(Int.abs(Time.now()));
    let now = Nat64.fromNat(Int.abs(Time.now()));
    // Deadline must be nanoseconds to match the rest of the clock usage (fix: seconds were added to ns).
    let deadline = if (scheduledAt > now) { scheduledAt + 604_800_000_000_000 } else { now + 2_592_000_000_000_000 };
    let feeBps = if (hostFeeBps > 1000) { 1000 } else { hostFeeBps };
    let info : TournamentInfo = {
      creator = creator;
      entryFee = entryFee;
      maxParticipants = maxParticipants;
      xftToJoin = xftToJoin;
      createdAt = now;
      deadline = deadline;
      gameType = gameType;
      metadata = metadata;
      payToken = payToken;
      isFFA = isFFA;
      status = 1;
      totalPrizePool = 0;
      hostFeeBps = feeBps;
      title = if (title == "") { gameType } else { title };
      console = console;
      scheduledAt = scheduledAt;
      betable = betable;
      marketId = marketId;
      teamEntry = teamEntry;
      registrationOpen = true;
      streamUrl = streamUrl;
      coverUrl = "";
    };
    tournaments.put(id, info);
    tournamentHosts.put(id, creator);
    tourCreatorPut(id, caller); // authoritative host principal for payouts
    tournamentParticipants.put(id, []);
    tournamentActives.put(id, []);
    id
  };

  /// Internal (caller-agnostic) link writer — auth is enforced by the entry
  /// points that call it (createTournamentBetableMarket / setTournamentBetable).
  private func setTournamentBetableInternal(id : TournamentId, who : Address, betable : Bool, marketId : Text) : Bool {
    switch (tournaments.get(id)) {
      case null { false };
      case (?t) {
        if (t.creator != who) { return false };
        if (betable and t.scheduledAt != 0) {
          let now = Nat64.fromNat(Int.abs(Time.now()));
          // scheduledAt stored as ns from FE — require ≥ 1h out when enabling
          if (t.scheduledAt < now + 3_600_000_000_000) { return false };
        };
        tournaments.put(id, { t with betable = betable; marketId = marketId });
        // Opening a market clears settled flag so claim is blocked until resolve
        if (betable and marketId != "") {
          betableSettledPut(id, false);
        } else if (not betable) {
          betableSettledDelete(id);
        };
        true
      };
    }
  };

  public func setTournamentBetable(id : TournamentId, who : Address, betable : Bool, marketId : Text) : async Bool {
    setTournamentBetableInternal(id, who, betable, marketId)
  };

  public query func getBackendPrincipal() : async Text {
    Principal.toText(Principal.fromActor(Gamerholic))
  };

  // ── Betable Esports factory (partner create; this canister is esports operator) ──
  type BetableSignalSource = {
    url : Text;
    title : Text;
    source_type : Text;
  };
  /// Live market_factory interface (create_esports_market may be added later).
  type BetableMarketType = { #multi_outcome };
  type BetableFeeSplitRecipient = {
    recipient : Principal;
    percentage : Nat;
    recipient_label : Text;
    username : ?Text;
  };
  type BetableMarketFactory = actor {
    create_market : shared (
      Text, // title
      Text, // description
      Text, // country
      Text, // category
      Int, // close_date
      Text, // yes_criteria / resolution
      Text, // no_criteria
      Float, // creator_fee
      [BetableSignalSource],
      ?Nat, // license_xft_id
      BetableMarketType,
      [Text], // outcomes
      Bool, // split_with_winner
      ?Nat, // split_percentage
      Text, // live_stream
      [BetableFeeSplitRecipient],
      Bool, // external_outcomes
      ?Principal, // fixed_split_recipient
      ?Blob // fixed_split_subaccount
    ) -> async Text;
    /// Esports partner path: market.creator = `host` (the GH host's Betable primary), so
    /// creator fees and early stop_bets rights belong to the host, not to this canister.
    create_esports_market : shared (
      Principal, // host (market creator)
      Text, // title
      Text, // description
      Text, // country
      Int, // close_date
      Text, // resolution_criteria
      Float, // creator_fee
      [BetableSignalSource],
      [Text], // outcomes
      Bool, // split_with_winner
      ?Nat, // split_percentage
      Text, // live_stream_url
      Principal, // fixed_split_recipient (gh_backend escrow owner)
      Blob // fixed_split_subaccount (escrow subaccount)
    ) -> async Text;
    /// Update accessor used by gh_backend to prove a market is #resolved before its
    /// claim gate can be unlocked (on-chain resolution proof for markBetableSettled).
    esports_market_resolved : shared (Text) -> async Bool;
  };

  /// Mainnet market_factory; override via setBetableMarketFactory (admin).
  private var betableMarketFactoryId : Text = "n5nod-dqaaa-aaaau-ag5ba-cai";

  public shared({ caller }) func setBetableMarketFactory(factoryId : Text) : async Bool {
    if (not (await isAdmin(Principal.toText(caller)))) { return false };
    if (Text.size(factoryId) < 10) { return false };
    betableMarketFactoryId := factoryId;
    true
  };

  public query func getBetableMarketFactory() : async Text {
    betableMarketFactoryId
  };

  /// Host opens Esports market: GH canister creates on Betable as operator; host Betable principal is market.creator.
  public shared({ caller }) func createTournamentBetableMarket(
    tournamentId : TournamentId,
    who : Address,
    betableHostPrincipal : Text,
    title : Text,
    description : Text,
    closeDateNs : Int,
    resolutionCriteria : Text,
    outcomes : [Text],
    splitWithWinner : Bool,
    splitPercentage : Nat,
    liveStreamUrl : Text,
    creatorFee : Float,
    game : Text,
    consoleName : Text
  ) : async Text {
    switch (tournaments.get(tournamentId)) {
      case null { return "" };
      case (?t) {
        if (t.creator != who) { return "" };
        // Auth: recorded host principal (msg.caller at create) or admin. Legacy
        // tournaments created before principal capture keep the text check above.
        let hostOk = switch (tourCreatorGet(tournamentId)) {
          case (?hp) { Principal.equal(hp, caller) };
          case null { true }; // legacy — creator-text check above already passed
        };
        if (not isAdminCaller(caller) and not hostOk) { return "" };
        if (outcomes.size() < 2) { return "" };
        if (Text.size(betableHostPrincipal) < 10) { return "" };
        let hostP = Principal.fromText(betableHostPrincipal);
        if (Principal.isAnonymous(hostP)) { return "" };
        let subBlob = await getTournamentSubaccount(tournamentId);
        if (subBlob.size() != 32) { return "" };
        let selfP = Principal.fromActor(Gamerholic);
        let fullTitle =
          if (Text.size(game) > 0) { title # " · " # game # " · " # consoleName } else { title };
        let fullDesc =
          description # "\n\nGame: " # game # "\nConsole: " # consoleName
          # "\nTournament ID: " # tournamentId # "\nSource: Gamerholic";
        let signals : [BetableSignalSource] = [{
          url = "gamerholic://tournament/" # tournamentId;
          title = game # " · " # consoleName;
          source_type = "data";
        }];
        let doSplit = splitWithWinner and splitPercentage >= 1 and splitPercentage <= 100;
        let splitOpt : ?Nat = if (doSplit) { ?splitPercentage } else { null };
        let fee = if (creatorFee <= 0.0 or creatorFee > 0.1) { 0.01 } else { creatorFee };
        try {
          let Factory = actor (betableMarketFactoryId) : BetableMarketFactory;
          // market.creator = hostP so the host owns creator fees + stop_bets rights;
          // fixed split recipient = this canister with the tournament escrow subaccount.
          let marketId = await Factory.create_esports_market(
            hostP,
            fullTitle,
            fullDesc,
            "Global",
            closeDateNs,
            resolutionCriteria,
            fee,
            signals,
            outcomes,
            doSplit,
            splitOpt,
            liveStreamUrl,
            selfP,
            subBlob,
          );
          if (Text.size(marketId) == 0) { return "" };
          let linked = setTournamentBetableInternal(tournamentId, who, true, marketId);
          if (not linked) { return "" };
          marketId
        } catch (_) {
          ""
        }
      };
    }
  };

  /// Host/player opens Esports market for heads-up challenge (not tourney-linked).
  public shared({ caller }) func createChallengeBetableMarket(
    challengeId : ChallengeId,
    who : Address,
    betableHostPrincipal : Text,
    title : Text,
    description : Text,
    closeDateNs : Int,
    resolutionCriteria : Text,
    outcomes : [Text],
    splitWithWinner : Bool,
    splitPercentage : Nat,
    liveStreamUrl : Text,
    creatorFee : Float,
    game : Text,
    consoleName : Text,
    scheduledAt : Nat64,
    monitor : Address
  ) : async Text {
    switch (challenges.get(challengeId)) {
      case null { return "" };
      case (?c) {
        if (c.tournament != "") { return "" };
        if (who != c.creator and who != c.opponent) { return "" };
        // Caller must be the recorded creator/opponent principal (or admin). Legacy
        // matches when the address itself is principal-shaped.
        let creatorOk = switch (challengeCreatorGet(challengeId)) {
          case (?cp) { Principal.equal(cp, caller) };
          case null { Principal.toText(caller) == c.creator };
        };
        let opponentOk = switch (challengeOpponentGet(challengeId)) {
          case (?op) { Principal.equal(op, caller) };
          case null { Principal.toText(caller) == c.opponent };
        };
        if (not isAdminCaller(caller) and not creatorOk and not opponentOk) { return "" };
        if (outcomes.size() < 2) { return "" };
        if (Text.size(betableHostPrincipal) < 10) { return "" };
        let hostP = Principal.fromText(betableHostPrincipal);
        if (Principal.isAnonymous(hostP)) { return "" };
        let subBlob = await getChallengeSubaccount(challengeId);
        if (subBlob.size() != 32) { return "" };
        let selfP = Principal.fromActor(Gamerholic);
        let fullTitle =
          if (Text.size(game) > 0) { title # " · " # game # " · " # consoleName } else { title };
        let fullDesc =
          description # "\n\nGame: " # game # "\nConsole: " # consoleName
          # "\nMatch ID: " # challengeId # "\nSource: Gamerholic";
        let signals : [BetableSignalSource] = [{
          url = "gamerholic://match/" # challengeId;
          title = game # " · " # consoleName;
          source_type = "data";
        }];
        let doSplit = splitWithWinner and splitPercentage >= 1 and splitPercentage <= 100;
        let splitOpt : ?Nat = if (doSplit) { ?splitPercentage } else { null };
        let fee = if (creatorFee <= 0.0 or creatorFee > 0.1) { 0.01 } else { creatorFee };
        try {
          let Factory = actor (betableMarketFactoryId) : BetableMarketFactory;
          // market.creator = hostP; fixed split recipient = this canister + challenge subaccount.
          let marketId = await Factory.create_esports_market(
            hostP,
            fullTitle,
            fullDesc,
            "Global",
            closeDateNs,
            resolutionCriteria,
            fee,
            signals,
            outcomes,
            doSplit,
            splitOpt,
            liveStreamUrl,
            selfP,
            subBlob,
          );
          if (Text.size(marketId) == 0) { return "" };
          let linked = await openChallengeBetable(
            challengeId,
            who,
            marketId,
            scheduledAt,
            monitor,
          );
          if (not linked) { return "" };
          marketId
        } catch (_) {
          ""
        }
      };
    }
  };

  public func setTournamentSchedule(id : TournamentId, who : Address, scheduledAt : Nat64) : async Bool {
    switch (tournaments.get(id)) {
      case null { false };
      case (?t) {
        if (t.creator != who) { return false };
        tournaments.put(id, { t with scheduledAt = scheduledAt });
        true
      };
    }
  };

  public query func getTournamentInfo(id : TournamentId) : async ?TournamentInfo { tournaments.get(id) };

  /// Roster in join order (CBL bracket seeding).
  public query func getTournamentParticipants(id : TournamentId) : async [Address] {
    switch (tournamentParticipants.get(id)) {
      case (?xs) xs;
      case null [];
    }
  };
  public query func getParticipants(id : TournamentId) : async [Address] { switch (tournamentParticipants.get(id)) { case (?xs) xs; case null [] } };
  public query func getActiveParticipants(id : TournamentId) : async [Address] { switch (tournamentActives.get(id)) { case (?xs) xs; case null [] } };
  public query func getHost(id : TournamentId) : async ?Address { tournamentHosts.get(id) };
  
  public func setTournamentMetadata(id : TournamentId, metadata : Text) : async Bool {
    switch (tournaments.get(id)) {
      case null { false };
      case (?t) { tournaments.put(id, { t with metadata = metadata }); true };
    }
  };

  public shared({ caller }) func joinTournament(id : TournamentId, player : Address) : async Bool {
    switch (tournaments.get(id)) {
      case null { return false };
      case (?tournament) {
        if (tournament.status != 1) { return false }; // Not open
        
        // Check SLA deadline
        let now = Nat64.fromNat(Int.abs(Time.now()));
        if (now > tournament.deadline) { return false }; // Past SLA deadline
        
        // Check if player is the host (creator cannot join own tournament)
        let host = switch (tournamentHosts.get(id)) { case (?h) h; case null "" };
        if (host == player) { return false }; // Creator cannot join own tournament
        
        let current = switch (tournamentParticipants.get(id)) { case (?xs) xs; case null [] };
        if (current.size() >= tournament.maxParticipants) { return false }; // Full
        
        // Check if already joined
        for (p in current.vals()) {
          if (p == player) { return false };
        };
        
        let updated = Array.append<Address>(current, [player]);
        tournamentParticipants.put(id, updated);
        // Record the joining principal (payout authorization for winners)
        addUniqueJoined(id, caller);
        true
      }
    }
  };

  public query func canJoinTournament(id : TournamentId, addr : Address) : async Bool {
    let host = switch (tournamentHosts.get(id)) { case (?h) h; case null "" };
    if (host != "" and host == addr) { return false };
    true
  };

  public func setHostFeeBps(id : TournamentId, bps : Nat) : async Bool {
    switch (tournaments.get(id)) {
      case null { false };
      case (?t) {
        if (bps > 1000) { return false }; // Max 10%
        tournaments.put(id, { t with hostFeeBps = bps });
        true
      }
    }
  };

  /// Host/admin cancels an open (status 1, not started) tournament. The record is kept
  /// (status 0) so entry fees can still be refunded via refundCancelledTournament —
  /// removing the record previously stranded escrow funds.
  public shared({ caller }) func cancelTournament(id : TournamentId, _reason : Text) : async Bool {
    switch (tournaments.get(id)) {
      case null { false };
      case (?t) {
        if (t.status != 1) { return false }; // only open tournaments can be cancelled here
        let hostOk = switch (tourCreatorGet(id)) {
          case (?hp) { Principal.equal(hp, caller) };
          case null { Principal.toText(caller) == t.creator };
        };
        if (not isAdminCaller(caller) and not hostOk) { return false };
        tournaments.put(id, { t with status = 0; registrationOpen = false });
        true
      };
    }
  };

  /// Admin cancels any tournament (moderator console / cheat handling). Record kept so
  /// escrow can be refunded or distributed afterwards.
  public shared({ caller }) func cancelTournamentByMod(id : TournamentId, reason : Text) : async Bool {
    switch (tournaments.get(id)) {
      case null { false };
      case (?tournament) {
        if (not isAdminCaller(caller)) { return false };
        // Get tournament participants for refunds
        let participants = switch (tournamentParticipants.get(id)) { 
          case (?xs) xs; 
          case null [] 
        };
        
        // Calculate total refund amount
        var totalRefunded = 0;
        var participantsRefunded : [Address] = [];
        
        // Refund entry fees to all participants (entry fees + service fees per policy)
        for (participant in participants.vals()) {
          if (tournament.entryFee > 0) {
            participantsRefunded := Array.append(participantsRefunded, [participant]);
            totalRefunded += tournament.entryFee;
          }
        };
        
        // Log refund transaction for audit trail
        let refundLog : TournamentRefundLog = {
          tournamentId = id;
          moderator = tournament.creator;
          refundAmount = tournament.entryFee;
          refundToken = tournament.payToken;
          refundReason = reason;
          timestamp = Nat64.fromNat(Int.abs(Time.now()));
          participantsRefunded = participantsRefunded;
          totalRefunded = totalRefunded;
        };
        
        // Add to tournament refunds tracking
        switch (tournamentRefunds.get(id)) {
          case null { tournamentRefunds.put(id, [refundLog]) };
          case (?logs) { tournamentRefunds.put(id, Array.append(logs, [refundLog])) }
        };
        
        // Update tournament status to cancelled (0)
        tournaments.put(id, { tournament with status = 0 });
        
        // Log moderator action
        let modLog : ModeratorActionLog = {
          tournamentId = id;
          moderator = tournament.creator;
          actionType = #Cancel;
          actionReason = reason;
          timestamp = Nat64.fromNat(Int.abs(Time.now()));
          affectedPlayers = participantsRefunded;
          metadata = "Tournament cancelled by moderator";
        };
        
        switch (moderatorActions.get(id)) {
          case null { moderatorActions.put(id, [modLog]) };
          case (?logs) { moderatorActions.put(id, Array.append(logs, [modLog])) }
        };
        
        true
      }
    }
  };

  // Lists
  public query func listTournaments() : async [(TournamentId, TournamentInfo)] {
    Iter.toArray(tournaments.entries())
  };
  public query func listChallenges() : async [(ChallengeId, ChallengeInfo)] {
    Iter.toArray(challenges.entries())
  };

  // Challenges
  public shared({ caller }) func createHeadsUpChallenge(creator : Address, challengeType : Nat, opponent : Address, gameType : Text, tournamentId : TournamentId, payToken : Text, metadata : Text) : async ChallengeId {
    await createChallengeEx(creator, challengeType, opponent, gameType, tournamentId, payToken, metadata, 0, gameType, "PC", 0, false, "", "", "", "")
  };

  /// Full create: entryFee (e8s), title, console, scheduledAt (ns), betable, marketId, monitor, creatorStream
  public shared({ caller }) func createChallengeEx(
    creator : Address,
    challengeType : Nat,
    opponent : Address,
    gameType : Text,
    tournamentId : TournamentId,
    payToken : Text,
    metadata : Text,
    entryFee : Nat,
    title : Text,
    console : Text,
    scheduledAt : Nat64,
    betable : Bool,
    marketId : Text,
    monitor : Address,
    creatorStream : Text,
    _reserved : Text,
  ) : async ChallengeId {
    challengeIdCounter += 1;
    let id : ChallengeId = "chal-" # Nat.toText(Int.abs(Time.now())) # "-" # Nat.toText(challengeIdCounter);
    let now = Nat64.fromNat(Int.abs(Time.now()));
    // Betable requires schedule ≥ 1 hour (ns)
    let betableOk = if (betable) {
      scheduledAt >= now + 3_600_000_000_000
    } else { true };
    let useBetable = betable and betableOk and tournamentId == "";
    // Tournament-linked challenges inherit no independent betable market when parent has none —
    // FE passes tournamentId; canister forces betable=false for tourney matches unless marketId set on tourney later.
    let finalBetable = if (tournamentId != "") { false } else { useBetable };
    let info : ChallengeInfo = {
      challengeType = challengeType;
      status = 1;
      creator = creator;
      opponent = opponent;
      entryFee = entryFee;
      totalPrizePool = entryFee;
      createdAt = now;
      currentParticipants = 1;
      player1score = 0;
      player2score = 0;
      scoreReporter = "";
      timeScored = 0;
      timeScoreConfirmed = 0;
      gameType = gameType;
      metadata = metadata;
      tournament = tournamentId;
      payToken = payToken;
      contractBalance = 0;
      expiresAt = now + 86_400_000_000_000; // 24h in ns
      autoResolveThreshold = 172_800_000_000_000; // 48h ns
      title = if (title == "") { gameType } else { title };
      console = console;
      scheduledAt = scheduledAt;
      betable = finalBetable;
      marketId = if (finalBetable) { if (marketId == "") { id # "-market" } else { marketId } } else { "" };
      monitor = monitor;
      creatorStream = creatorStream;
      opponentStream = "";
      scoreIsFinal = false;
      cancelRequester = ("" : Address);
      cancelRequestedAt = (0 : Nat64);
      disputeVideo = "";
      disputeReason = "";
      disputeBy = ("" : Address);
    };
    challenges.put(id, info);
    challengeParticipants.put(id, [creator]);
    // Authoritative creator principal (winner-side proof on payout)
    challengeCreatorPut(id, caller);
    id
  };

  public query func getChallengeInfo(id : ChallengeId) : async ?ChallengeInfo { challenges.get(id) };

  // Check if a challenge has expired
  public query func isChallengeExpired(id : ChallengeId) : async Bool {
    switch (challenges.get(id)) {
      case null false;
      case (?challenge) {
        let now = Nat64.fromNat(Int.abs(Time.now()));
        now > challenge.expiresAt
      };
    }
  };

  // Get challenges approaching expiration (within specified hours)
  public query func getExpiringChallenges(hoursBeforeExpiration : Nat64) : async [(ChallengeId, ChallengeInfo)] {
    var expiring : [(ChallengeId, ChallengeInfo)] = [];
    let now = Nat64.fromNat(Int.abs(Time.now()));
    let threshold = hoursBeforeExpiration * 3600; // Convert hours to seconds
    
    for ((id, challenge) in challenges.entries()) {
      if (challenge.status == 1 and now > challenge.expiresAt - threshold and now <= challenge.expiresAt) {
        expiring := Array.append<(ChallengeId, ChallengeInfo)>(expiring, [(id, challenge)]);
      };
    };
    
    expiring
  };

  // Get challenges that have expired but not yet auto-resolved
  public query func getStaleChallenges() : async [(ChallengeId, ChallengeInfo)] {
    var stale : [(ChallengeId, ChallengeInfo)] = [];
    let now = Nat64.fromNat(Int.abs(Time.now()));
    
    for ((id, challenge) in challenges.entries()) {
      if (challenge.status == 1 and now > challenge.expiresAt and now <= challenge.expiresAt + challenge.autoResolveThreshold) {
        stale := Array.append<(ChallengeId, ChallengeInfo)>(stale, [(id, challenge)]);
      };
    };
    
    stale
  };

  // Auto-resolve all expired challenges in batch
  public func autoResolveAllExpiredChallenges() : async Nat {
    let expiredChallenges = await getExpiredChallenges();
    var resolvedCount = 0;
    
    for (challengeId in expiredChallenges.vals()) {
      if (await autoResolveExpiredChallenge(challengeId)) {
        resolvedCount := resolvedCount + 1;
      };
    };
    
    resolvedCount
  };

  public query func getExpiredChallenges() : async [ChallengeId] {
    var expired : [ChallengeId] = [];
    let now = Nat64.fromNat(Int.abs(Time.now()));
    
    for ((id, challenge) in challenges.entries()) {
      if (challenge.status == 1 and now > challenge.expiresAt + challenge.autoResolveThreshold) {
        expired := Array.append<ChallengeId>(expired, [id]);
      };
    };
    
    expired
  };

  // Auto-resolve expired challenge (cancel and refund)
  public func autoResolveExpiredChallenge(id : ChallengeId) : async Bool {
    switch (challenges.get(id)) {
      case null false;
      case (?challenge) {
        if (challenge.status != 1) { return false }; // Only auto-resolve open challenges
        
        let now = Nat64.fromNat(Int.abs(Time.now()));
        if (now <= challenge.expiresAt + challenge.autoResolveThreshold) {
          return false; // Not yet eligible for auto-resolution
        };
        
        // Cancel the challenge (status 6 = cancelled — distinct from 4 = confirmed/settled).
        // Actual escrow refunds are executed by refundCancelledChallenge (real ledger legs).
        challenges.put(id, { challenge with status = 6 });
        
        // Record treasury transaction for the eventual refund
        let _txId = recordTreasuryTransaction(
          #Withdrawal,
          challenge.payToken,
          challenge.contractBalance,
          ?"treasury",
          ?challenge.creator,
          ?id,
          null,
          "Auto-cancel for expired challenge (refund via refundCancelledChallenge)"
        );
        
        true
      };
    }
  };

  // Extend challenge expiration time
  public func extendChallengeExpiration(id : ChallengeId, additionalTime : Nat64) : async Bool {
    switch (challenges.get(id)) {
      case null false;
      case (?challenge) {
        if (challenge.status != 1) { return false }; // Only extend open challenges
        
        challenges.put(id, { challenge with expiresAt = challenge.expiresAt + additionalTime });
        true
      };
    }
  };

  // Batch auto-resolve expired challenges (can be called by moderators or automated)
  public func batchAutoResolveExpiredChallenges() : async Nat {
    let expiredChallenges = await getExpiredChallenges();
    var resolvedCount = 0;
    
    for (challengeId in expiredChallenges.vals()) {
      if (await autoResolveExpiredChallenge(challengeId)) {
        resolvedCount := resolvedCount + 1;
      };
    };
    
    resolvedCount
  };

  public shared({ caller }) func joinChallenge(id : ChallengeId, player : Address) : async Bool {
    await joinChallengeEx(id, player, "")
  };

  public shared({ caller }) func joinChallengeEx(id : ChallengeId, player : Address, opponentStream : Text) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (c.status != 1) { return false }; // Not open
        let now = Nat64.fromNat(Int.abs(Time.now()));
        if (now > c.expiresAt) { return false };
        if (c.currentParticipants >= 2) { return false };
        if (player == c.creator) { return false };
        // If creator named an invitee, only that player may accept
        if (c.opponent != "" and c.opponent != player) { return false };
        let parts = switch (challengeParticipants.get(id)) { case (?xs) xs; case null [] };
        for (p in parts.vals()) {
          if (p == player) { return false };
        };
        // Status 2 = in progress (both seats)
        challenges.put(id, {
          c with
          opponent = player;
          opponentStream = opponentStream;
          currentParticipants = 2;
          status = 2;
          totalPrizePool = c.entryFee * 2;
        });
        challengeParticipants.put(id, Array.append<Address>(parts, [player]));
        // Authoritative opponent principal (winner-side proof on payout)
        challengeOpponentPut(id, caller);
        true
      }
    }
  };

  public func setPlayerStream(id : ChallengeId, who : Address, streamUrl : Text) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (who == c.creator) {
          challenges.put(id, { c with creatorStream = streamUrl });
          true
        } else if (who == c.opponent) {
          challenges.put(id, { c with opponentStream = streamUrl });
          true
        } else { false }
      }
    }
  };

  public func setChallengeMonitor(id : ChallengeId, who : Address, monitor : Address) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (who != c.creator and who != c.opponent) { return false };
        // Betable requires monitor
        challenges.put(id, { c with monitor = monitor });
        true
      }
    }
  };

  /// Internal (caller-agnostic) betable link writer for heads-up matches. Auth is
  /// enforced by the entry points that call it (createChallengeBetableMarket / openChallengeBetable).
  private func openChallengeBetableInternal(id : ChallengeId, who : Address, marketId : Text, scheduledAt : Nat64, monitor : Address) : Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (c.tournament != "") { return false }; // Tourney matches cannot open independent markets
        if (c.betable) { return false };
        if (c.player1score > 0 or c.player2score > 0 or c.scoreIsFinal) { return false };
        if (who != c.creator and who != c.opponent) { return false };
        let mon = if (monitor != "") { monitor } else { c.monitor };
        if (mon == "") { return false };
        let now = Nat64.fromNat(Int.abs(Time.now()));
        let sched = if (scheduledAt > 0) { scheduledAt } else { c.scheduledAt };
        if (sched < now + 3_600_000_000_000) { return false };
        let mid = if (marketId == "") { id # "-market" } else { marketId };
        challenges.put(id, {
          c with
          betable = true;
          marketId = mid;
          scheduledAt = sched;
          monitor = mon;
        });
        betableSettledPut(id, false);
        true
      }
    }
  };

  public func openChallengeBetable(id : ChallengeId, who : Address, marketId : Text, scheduledAt : Nat64, monitor : Address) : async Bool {
    openChallengeBetableInternal(id, who, marketId, scheduledAt, monitor)
  };

  public func submitScore(id : ChallengeId, p1 : Nat, p2 : Nat) : async Bool {
    await submitScoreEx(id, p1, p2, "", false)
  };

  public shared({ caller }) func submitScoreEx(id : ChallengeId, p1 : Nat, p2 : Nat, reporter : Address, isFinal : Bool) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (c.status != 2 and c.status != 3) { return false }; // in progress or resubmit pending
        if (c.cancelRequester != "") { return false }; // pause while cancel pending
        if (c.currentParticipants < 2) { return false };
        // The caller must be the seat being reported, or an admin. Before this,
        // any caller could pass a non-player reporter string and auto-settle.
        let callerIsSeat = isSeatCaller(c, id, reporter, caller);
        let callerIsAdmin = isAdminCaller(caller);
        let callerIsMonitor = c.monitor != "" and reporter == c.monitor and callerIsAdmin;
        if (not callerIsSeat and not callerIsMonitor and not callerIsAdmin) { return false };
        let now = Nat64.fromNat(Int.abs(Time.now()));
        // Official report (monitor or non-player) settles immediately — no confirm
        let isPlayerReporter = reporter == c.creator or reporter == c.opponent;
        let isMonitorReporter = c.monitor != "" and reporter == c.monitor;
        let autoSettle = isMonitorReporter or (not isPlayerReporter and reporter != "");
        challenges.put(id, {
          c with
          player1score = p1;
          player2score = p2;
          scoreReporter = reporter;
          timeScored = now;
          timeScoreConfirmed = if (autoSettle) { now } else { c.timeScoreConfirmed };
          scoreIsFinal = if (autoSettle) { true } else { isFinal };
          status = if (autoSettle) { 4 } else { 3 };
        });
        true
      }
    }
  };

  public shared({ caller }) func confirmScore(id : ChallengeId, confirmer : Address) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (c.status != 3) { return false }; // Not scored
        if (confirmer == c.scoreReporter) { return false }; // Other party confirms
        if (not isSeatCaller(c, id, confirmer, caller) and not isAdminCaller(caller)) { return false };
        let now = Nat64.fromNat(Int.abs(Time.now()));
        // Confirm always settles the match
        challenges.put(id, {
          c with
          status = 4; // settled
          scoreIsFinal = true;
          timeScoreConfirmed = now;
        });
        true
      }
    }
  };

  // Settlement helpers
  func computeSettlement(pot : Nat, rakePercent : Nat) : Settlement {
    let rake = (pot * rakePercent) / 100;
    let cycles = (rake * 60) / 100;
    let treasury = (rake * 25) / 100;
    let platform = (rake * 15) / 100;
    {
      pot = pot - rake;
      rakePercent = rakePercent;
      rake = rake;
      winner = "";
      claimed = false;
    }
  };
  
  func computeGamerSettlement(pot : Nat, gamerAddress : Address) : async Settlement {
    // Get gamer's base rake and any penalty multiplier
    let gamer = switch (gamers.get(gamerAddress)) {
      case (?g) g;
      case null {
        // Create default gamer if doesn't exist
        let defaultGamer : Gamer = {
          wallet = gamerAddress;
          username = "Anonymous";
          avatarUrl = "";
          baseRake = 800; // 8% default
          totalGamesPlayed = 0;
          totalTournamentsHosted = 0;
          disputeWinRate = 0;
          upvotes = 0;
          penaltyMultiplier = 1;
          wins = 0;
          losses = 0;
          currentWinStreak = 0;
          currentLossStreak = 0;
          longestWinStreak = 0;
          longestLossStreak = 0;
          gameRecords = [];
          // Earnings tracking
          totalHeadsUpEarnings = 0;
          totalHeadsUpLosses = 0;
          totalTournamentEarnings = 0;
          totalTournamentLosses = 0;
          tournamentWins = 0;
          tournamentLosses = 0;
          earningsByToken = [];
        };
        gamers.put(gamerAddress, defaultGamer);
        defaultGamer
      };
    };
    
    // Calculate effective rake with penalty multiplier
    let effectiveRake = (gamer.baseRake * gamer.penaltyMultiplier) / 100;
    
    computeSettlement(pot, effectiveRake)
  };

  public shared({ caller }) func claimChallenge(id : ChallengeId, pot : Nat, winner : Address, serviceFee : Nat) : async Bool {
    switch (challenges.get(id)) {
      case null { return false };
      case (?c) {
        if (c.status != 4) { return false }; // Not confirmed
        if (not c.scoreIsFinal) { return false };
        // Block prize claim until linked betable market is marked settled
        if (not requireBetableSettled(id, c.betable, c.marketId)) { return false };
        // Single-shot claim
        switch (settlementsCh.get(id)) {
          case (?s) { if (s.claimed) { return false } };
          case null {};
        };
        // Winner must be the higher-score side of the confirmed match
        if (winner != scoreWinnerAddress(c)) { return false };
        // Caller must be the recorded winner seat (or admin / legacy principal-shaped seat)
        let winnerAddr = scoreWinnerAddress(c);
        let winnerOpt : ?Principal = if (winnerAddr == c.creator) {
          challengeCreatorGet(id)
        } else {
          challengeOpponentGet(id)
        };
        let callerOk = switch (winnerOpt) {
          case (?wp) { Principal.equal(wp, caller) };
          case null { Principal.toText(caller) == winnerAddr };
        };
        if (not callerOk and not isAdminCaller(caller)) { return false };

        // Determine the loser for statistics update
        let participants = switch (challengeParticipants.get(id)) {
          case (?parts) parts;
          case null [];
        };
        
        var loser = "";
        for (participant in participants.vals()) {
          if (participant != winner) {
            loser := participant;
          };
        };
        
        if (loser == "") { return false }; // Could not determine loser
        
        // Do not trust a client pot above what the escrow actually holds.
        let ledger = icrc1LedgerActor();
        let escrowBalance = await ledger.icrc1_balance_of({
          owner = Principal.fromActor(Gamerholic);
          subaccount = ?subaccountForChallenge(id);
        });
        let usePot = if (pot > escrowBalance) { escrowBalance } else { pot };
        
        // Update gamer statistics before processing settlement
        updateGamerStatistics(winner, loser, c.gameType, c.entryFee);
        
        let settlement = await computeGamerSettlement(usePot, winner);
        
        // Update earnings tracking for heads-up challenge
        updateGamerEarnings(winner, false, true, settlement.pot, c.payToken); // Winner earnings
        updateGamerEarnings(loser, false, false, c.entryFee, c.payToken); // Loser losses (entry fee)
        
        // Record treasury transactions for immutable audit trail
        let txId1 = recordTreasuryTransaction(
          #RakeCollection,
          c.payToken,
          settlement.rake,
          ?c.creator,
          null,
          ?id,
          null,
          "Rake collected from challenge " # id
        );
        
        let txId2 = recordTreasuryTransaction(
          #PrizeDistribution,
          c.payToken,
          settlement.pot,
          null,
          ?winner,
          ?id,
          null,
          "Prize distributed to winner of challenge " # id
        );
        
        // Allocate cycles from rake (60% of rake goes to cycles)
        let cyclesFromRake = (settlement.rake * 60) / 100;
        let _ = await allocateCycles(Principal.fromActor(Gamerholic), id, cyclesFromRake);
        
        settlementsCh.put(id, { settlement with winner = winner; claimed = true });
        // Claim does NOT flip status (4 = confirmed); the native distribute engine and
        // mirror consume this state. Money moves via distributeChallengePrizeNativeICP.
        true
      }
    }
  };

  // Minimal gamer profile APIs for frontend
  public func upsertGamer(a : Address, username : Text, avatarUrl : Text) : async () {
    switch (gamers.get(a)) {
      case (?g) {
        let updated = { g with username = username; avatarUrl = avatarUrl };
        gamers.put(a, updated);
      };
      case null {
        let now = Nat64.fromNat(Int.abs(Time.now()));
        let defaultGamer : Gamer = {
          wallet = a;
          username = username;
          avatarUrl = avatarUrl;
          baseRake = 800;
          totalGamesPlayed = 0;
          totalTournamentsHosted = 0;
          disputeWinRate = 0;
          upvotes = 0;
          penaltyMultiplier = 1;
          wins = 0;
          losses = 0;
          currentWinStreak = 0;
          currentLossStreak = 0;
          longestWinStreak = 0;
          longestLossStreak = 0;
          gameRecords = [];
          totalHeadsUpEarnings = 0;
          totalHeadsUpLosses = 0;
          totalTournamentEarnings = 0;
          totalTournamentLosses = 0;
          tournamentWins = 0;
          tournamentLosses = 0;
          earningsByToken = [];
        };
        gamers.put(a, defaultGamer);
      }
    }
  };

  public query func getGamer(a : Address) : async ?{ wallet : Address; username : Text; avatarUrl : Text } {
    switch (gamers.get(a)) {
      case (?g) ?{ wallet = g.wallet; username = g.username; avatarUrl = g.avatarUrl };
      case null null;
    }
  };

  public query func listGamers() : async [{ wallet : Address; username : Text; avatarUrl : Text }] {
    var xs : [{ wallet : Address; username : Text; avatarUrl : Text }] = [];
    for (g in gamers.vals()) {
      xs := Array.append(xs, [{ wallet = g.wallet; username = g.username; avatarUrl = g.avatarUrl }]);
    };
    xs
  };

  public query func searchGamersUsernameLike(q : Text) : async [{ wallet : Address; username : Text; avatarUrl : Text }] {
    var xs : [{ wallet : Address; username : Text; avatarUrl : Text }] = [];
    for (g in gamers.vals()) {
      if (Text.contains(g.username, #text q)) {
        xs := Array.append(xs, [{ wallet = g.wallet; username = g.username; avatarUrl = g.avatarUrl }]);
      }
    };
    xs
  };

  public func setGamerProfileMeta(a : Address, meta : Text) : async Bool {
    gamerProfileMeta.put(a, meta);
    true
  };

  public query func getGamerProfileMeta(a : Address) : async ?Text { gamerProfileMeta.get(a) };

  // Update gamer statistics when a challenge is completed
  func updateGamerStatistics(winner : Address, loser : Address, gameType : Text, entryFee : Nat) : () {
    // Only update statistics for games with minimum wager (daily min bet requirement)
    let minBet = switch (minBetByGame.get(gameType)) {
      case (?bet) bet;
      case null 0;
    };
    
    if (entryFee >= minBet and minBet > 0) {
      // Update winner statistics
      switch (gamers.get(winner)) {
        case (?winnerGamer) {
          let newWins = winnerGamer.wins + 1;
          let newCurrentWinStreak = winnerGamer.currentWinStreak + 1;
          let newCurrentLossStreak = 0;
          let newLongestWinStreak = if (newCurrentWinStreak > winnerGamer.longestWinStreak) { newCurrentWinStreak } else { winnerGamer.longestWinStreak };
          
          // Update per-game records
          var updatedGameRecords = winnerGamer.gameRecords;
          var foundGame = false;
          var newRecords : [(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })] = [];
          
          for ((game, record) in updatedGameRecords.vals()) {
            if (game == gameType) {
              foundGame := true;
              let newGameWins = record.wins + 1;
              let newGameWinStreak = record.winStreak + 1;
              let newGameLossStreak = 0;
              newRecords := Array.append<(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })>(newRecords, [(game, { wins = newGameWins; losses = record.losses; winStreak = newGameWinStreak; lossStreak = newGameLossStreak })]);
            } else {
              newRecords := Array.append<(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })>(newRecords, [(game, record)]);
            };
          };
          
          if (not foundGame) {
            newRecords := Array.append<(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })>(newRecords, [(gameType, { wins = 1; losses = 0; winStreak = 1; lossStreak = 0 })]);
          };
          
          gamers.put(winner, {
            wallet = winnerGamer.wallet;
            username = winnerGamer.username;
            avatarUrl = winnerGamer.avatarUrl;
            baseRake = winnerGamer.baseRake;
            totalGamesPlayed = winnerGamer.totalGamesPlayed + 1;
            totalTournamentsHosted = winnerGamer.totalTournamentsHosted;
            disputeWinRate = winnerGamer.disputeWinRate;
            upvotes = winnerGamer.upvotes;
            penaltyMultiplier = winnerGamer.penaltyMultiplier;
            wins = newWins;
            losses = winnerGamer.losses;
            currentWinStreak = newCurrentWinStreak;
            currentLossStreak = newCurrentLossStreak;
            longestWinStreak = newLongestWinStreak;
            longestLossStreak = winnerGamer.longestLossStreak;
            gameRecords = newRecords;
            earningsByToken = winnerGamer.earningsByToken;
            totalHeadsUpEarnings = winnerGamer.totalHeadsUpEarnings;
            totalHeadsUpLosses = winnerGamer.totalHeadsUpLosses;
            totalTournamentEarnings = winnerGamer.totalTournamentEarnings;
            totalTournamentLosses = winnerGamer.totalTournamentLosses;
            tournamentWins = winnerGamer.tournamentWins;
            tournamentLosses = winnerGamer.tournamentLosses;
          });
        };
        case null {};
      };
      
      // Update loser statistics
      switch (gamers.get(loser)) {
        case (?loserGamer) {
          let newLosses = loserGamer.losses + 1;
          let newCurrentWinStreak = 0;
          let newCurrentLossStreak = loserGamer.currentLossStreak + 1;
          let newLongestLossStreak = if (newCurrentLossStreak > loserGamer.longestLossStreak) { newCurrentLossStreak } else { loserGamer.longestLossStreak };
          
          // Update per-game records
          var updatedGameRecords = loserGamer.gameRecords;
          var foundGame = false;
          var newRecords : [(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })] = [];
          
          for ((game, record) in updatedGameRecords.vals()) {
            if (game == gameType) {
              foundGame := true;
              let newGameLosses = record.losses + 1;
              let newGameWinStreak = 0;
              let newGameLossStreak = record.lossStreak + 1;
              newRecords := Array.append<(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })>(newRecords, [(game, { wins = record.wins; losses = newGameLosses; winStreak = newGameWinStreak; lossStreak = newGameLossStreak })]);
            } else {
              newRecords := Array.append<(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })>(newRecords, [(game, record)]);
            };
          };
          
          if (not foundGame) {
            newRecords := Array.append<(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })>(newRecords, [(gameType, { wins = 0; losses = 1; winStreak = 0; lossStreak = 1 })]);
          };
          
          gamers.put(loser, {
            wallet = loserGamer.wallet;
            username = loserGamer.username;
            avatarUrl = loserGamer.avatarUrl;
            baseRake = loserGamer.baseRake;
            totalGamesPlayed = loserGamer.totalGamesPlayed + 1;
            totalTournamentsHosted = loserGamer.totalTournamentsHosted;
            disputeWinRate = loserGamer.disputeWinRate;
            upvotes = loserGamer.upvotes;
            penaltyMultiplier = loserGamer.penaltyMultiplier;
            wins = loserGamer.wins;
            losses = newLosses;
            currentWinStreak = newCurrentWinStreak;
            currentLossStreak = newCurrentLossStreak;
            longestWinStreak = loserGamer.longestWinStreak;
            longestLossStreak = newLongestLossStreak;
            gameRecords = newRecords;
            earningsByToken = loserGamer.earningsByToken;
            totalHeadsUpEarnings = loserGamer.totalHeadsUpEarnings;
            totalHeadsUpLosses = loserGamer.totalHeadsUpLosses;
            totalTournamentEarnings = loserGamer.totalTournamentEarnings;
            totalTournamentLosses = loserGamer.totalTournamentLosses;
            tournamentWins = loserGamer.tournamentWins;
            tournamentLosses = loserGamer.tournamentLosses;
          });
        };
        case null {};
      };
    };
  };

  public query func getChallengeSettlement(id : ChallengeId) : async ?Settlement { settlementsCh.get(id) };

  // Gamer statistics functions
  public query func getGamerStats(address : Address) : async ?{
    wins : Nat;
    losses : Nat;
    winRate : Nat;
    currentWinStreak : Nat;
    currentLossStreak : Nat;
    longestWinStreak : Nat;
    longestLossStreak : Nat;
    totalGamesPlayed : Nat;
    gameRecords : [(Text, { wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat })];
  } {
    switch (gamers.get(address)) {
      case (?gamer) {
        let totalGames = gamer.wins + gamer.losses;
        let winRate = if (totalGames > 0) { (gamer.wins * 100) / totalGames } else { 0 };
        ?{
          wins = gamer.wins;
          losses = gamer.losses;
          winRate = winRate;
          currentWinStreak = gamer.currentWinStreak;
          currentLossStreak = gamer.currentLossStreak;
          longestWinStreak = gamer.longestWinStreak;
          longestLossStreak = gamer.longestLossStreak;
          totalGamesPlayed = totalGames;
          gameRecords = gamer.gameRecords;
        }
      };
      case null null;
    }
  };

  public query func getGamerGameStats(address : Address, gameType : Text) : async ?{
    wins : Nat;
    losses : Nat;
    winRate : Nat;
    winStreak : Nat;
    lossStreak : Nat;
  } {
    switch (gamers.get(address)) {
      case (?gamer) {
        var gameStats : ?{ wins : Nat; losses : Nat; winStreak : Nat; lossStreak : Nat } = null;
        for ((game, record) in gamer.gameRecords.vals()) {
          if (game == gameType) {
            gameStats := ?record;
          };
        };
        switch (gameStats) {
          case (?stats) {
            let totalGames = stats.wins + stats.losses;
            let winRate = if (totalGames > 0) { (stats.wins * 100) / totalGames } else { 0 };
            ?{
              wins = stats.wins;
              losses = stats.losses;
              winRate = winRate;
              winStreak = stats.winStreak;
              lossStreak = stats.lossStreak;
            }
          };
          case null ?{ wins = 0; losses = 0; winRate = 0; winStreak = 0; lossStreak = 0 };
        }
      };
      case null null;
    }
  };

  public query func getGamerEarnings(address : Address) : async ?{
    totalHeadsUpEarnings : Nat;
    totalHeadsUpLosses : Nat;
    totalTournamentEarnings : Nat;
    totalTournamentLosses : Nat;
    tournamentWins : Nat;
    tournamentLosses : Nat;
    netProfit : Int;
    profitMargin : Nat;
    earningsByToken : [(Text, { headsUpEarnings : Nat; headsUpLosses : Nat; tournamentEarnings : Nat; tournamentLosses : Nat })];
  } {
    switch (gamers.get(address)) {
      case (?gamer) {
        let totalEarnings = gamer.totalHeadsUpEarnings + gamer.totalTournamentEarnings;
        let totalLosses = gamer.totalHeadsUpLosses + gamer.totalTournamentLosses;
        let netProfit = 0;
        let profitMargin = if (totalEarnings + totalLosses > 0) {
          (totalEarnings * 100) / (totalEarnings + totalLosses)
        } else { 0 };
        
        ?{
          totalHeadsUpEarnings = gamer.totalHeadsUpEarnings;
          totalHeadsUpLosses = gamer.totalHeadsUpLosses;
          totalTournamentEarnings = gamer.totalTournamentEarnings;
          totalTournamentLosses = gamer.totalTournamentLosses;
          tournamentWins = gamer.tournamentWins;
          tournamentLosses = gamer.tournamentLosses;
          netProfit = netProfit;
          profitMargin = profitMargin;
          earningsByToken = gamer.earningsByToken;
        }
      };
      case null null;
    }
  };

  public query func getGamerTokenEarnings(address : Address, token : Text) : async ?{
    headsUpEarnings : Nat;
    headsUpLosses : Nat;
    tournamentEarnings : Nat;
    tournamentLosses : Nat;
    netProfit : Int;
  } {
    switch (gamers.get(address)) {
      case (?gamer) {
        var tokenEarnings : ?{ headsUpEarnings : Nat; headsUpLosses : Nat; tournamentEarnings : Nat; tournamentLosses : Nat } = null;
        for ((tokenSymbol, earnings) in gamer.earningsByToken.vals()) {
          if (tokenSymbol == token) {
            tokenEarnings := ?earnings;
          };
        };
        switch (tokenEarnings) {
          case (?earnings) {
            let totalEarnings = earnings.headsUpEarnings + earnings.tournamentEarnings;
            let totalLosses = earnings.headsUpLosses + earnings.tournamentLosses;
            let netProfit = 0;
            ?{
              headsUpEarnings = earnings.headsUpEarnings;
              headsUpLosses = earnings.headsUpLosses;
              tournamentEarnings = earnings.tournamentEarnings;
              tournamentLosses = earnings.tournamentLosses;
              netProfit = netProfit;
            }
          };
          case null ?{ headsUpEarnings = 0; headsUpLosses = 0; tournamentEarnings = 0; tournamentLosses = 0; netProfit = 0 };
        }
      };
      case null null;
    }
  };

  // Video recording system for disputes
  type VideoEvidence = {
    disputeId : ChallengeId;
    uploader : Address;
    uploadTime : Nat64;
    videoHash : Text; // IPFS hash or similar
    description : Text;
  };

  transient var videoEvidences = HashMap.HashMap<ChallengeId, [VideoEvidence]>(256, Text.equal, Text.hash);

  public func uploadVideoEvidence(disputeId : ChallengeId, uploader : Address, videoHash : Text, description : Text) : async Bool {
    // Check if dispute exists
    switch (disputes.get(disputeId)) {
      case null { return false };
      case (?dispute) {
        if (dispute.status != #Active) { return false }; // Can only upload for active disputes
        
        let now = Nat64.fromNat(Int.abs(Time.now()));
        let evidence : VideoEvidence = {
          disputeId = disputeId;
          uploader = uploader;
          uploadTime = now;
          videoHash = videoHash;
          description = description;
        };
        
        switch (videoEvidences.get(disputeId)) {
          case (?currentEvidences) {
            let updatedEvidences = Array.append<VideoEvidence>(currentEvidences, [evidence]);
            videoEvidences.put(disputeId, updatedEvidences);
          };
          case null {
            videoEvidences.put(disputeId, [evidence]);
          };
        };
        
        true
      }
    }
  };

  public query func getVideoEvidences(disputeId : ChallengeId) : async [VideoEvidence] {
    switch (videoEvidences.get(disputeId)) {
      case (?evidences) evidences;
      case null [];
    }
  };

  public query func getDisputeWithEvidence(disputeId : ChallengeId) : async ?{
    dispute : Dispute;
    evidences : [VideoEvidence];
  } {
    switch (disputes.get(disputeId)) {
      case (?dispute) {
        let evidences = switch (videoEvidences.get(disputeId)) {
          case (?evs) evs;
          case null [];
        };
        ?{ dispute = dispute; evidences = evidences }
      };
      case null null;
    }
  };

  // Helper function to update gamer earnings
  func updateGamerEarnings(
    gamerAddress : Address, 
    isTournament : Bool, 
    isWin : Bool, 
    amount : Nat, 
    tokenType : Text
  ) : () {
    switch (gamers.get(gamerAddress)) {
      case (?gamer) {
        let baseUpdated = if (isTournament) {
          if (isWin) {
            { gamer with totalTournamentEarnings = gamer.totalTournamentEarnings + amount; tournamentWins = gamer.tournamentWins + 1 }
          } else {
            { gamer with totalTournamentLosses = gamer.totalTournamentLosses + amount; tournamentLosses = gamer.tournamentLosses + 1 }
          }
        } else {
          if (isWin) {
            { gamer with totalHeadsUpEarnings = gamer.totalHeadsUpEarnings + amount }
          } else {
            { gamer with totalHeadsUpLosses = gamer.totalHeadsUpLosses + amount }
          }
        };

        var foundToken = false;
        var newEarningsByToken : [(Text, { headsUpEarnings : Nat; headsUpLosses : Nat; tournamentEarnings : Nat; tournamentLosses : Nat })] = [];
        for ((token, earnings) in baseUpdated.earningsByToken.vals()) {
          if (token == tokenType) {
            foundToken := true;
            let updatedEarnings = if (isTournament) {
              if (isWin) {
                { headsUpEarnings = earnings.headsUpEarnings; headsUpLosses = earnings.headsUpLosses; tournamentEarnings = earnings.tournamentEarnings + amount; tournamentLosses = earnings.tournamentLosses }
              } else {
                { headsUpEarnings = earnings.headsUpEarnings; headsUpLosses = earnings.headsUpLosses; tournamentEarnings = earnings.tournamentEarnings; tournamentLosses = earnings.tournamentLosses + amount }
              }
            } else {
              if (isWin) {
                { headsUpEarnings = earnings.headsUpEarnings + amount; headsUpLosses = earnings.headsUpLosses; tournamentEarnings = earnings.tournamentEarnings; tournamentLosses = earnings.tournamentLosses }
              } else {
                { headsUpEarnings = earnings.headsUpEarnings; headsUpLosses = earnings.headsUpLosses + amount; tournamentEarnings = earnings.tournamentEarnings; tournamentLosses = earnings.tournamentLosses }
              }
            };
            newEarningsByToken := Array.append<(Text, { headsUpEarnings : Nat; headsUpLosses : Nat; tournamentEarnings : Nat; tournamentLosses : Nat })>(newEarningsByToken, [(token, updatedEarnings)]);
          } else {
            newEarningsByToken := Array.append<(Text, { headsUpEarnings : Nat; headsUpLosses : Nat; tournamentEarnings : Nat; tournamentLosses : Nat })>(newEarningsByToken, [(token, earnings)]);
          };
        };

        if (not foundToken) {
          let newEarnings = if (isTournament) {
            if (isWin) {
              { headsUpEarnings = 0; headsUpLosses = 0; tournamentEarnings = amount; tournamentLosses = 0 }
            } else {
              { headsUpEarnings = 0; headsUpLosses = 0; tournamentEarnings = 0; tournamentLosses = amount }
            }
          } else {
            if (isWin) {
              { headsUpEarnings = amount; headsUpLosses = 0; tournamentEarnings = 0; tournamentLosses = 0 }
            } else {
              { headsUpEarnings = 0; headsUpLosses = amount; tournamentEarnings = 0; tournamentLosses = 0 }
            }
          };
          newEarningsByToken := Array.append<(Text, { headsUpEarnings : Nat; headsUpLosses : Nat; tournamentEarnings : Nat; tournamentLosses : Nat })>(newEarningsByToken, [(tokenType, newEarnings)]);
        };

        let finalGamer = { baseUpdated with earningsByToken = newEarningsByToken };
        gamers.put(gamerAddress, finalGamer);
      };
      case null {};
    }
  };
  // Helper function to encode bytes as hex string
  func hexEncode(bytes : [Nat8]) : Text {
    var result = "";
    for (byte in bytes.vals()) {
      let high = byte / 16;
      let low = byte % 16;
      result := result # (switch (high) {
        case (0) "0";
        case (1) "1";
        case (2) "2";
        case (3) "3";
        case (4) "4";
        case (5) "5";
        case (6) "6";
        case (7) "7";
        case (8) "8";
        case (9) "9";
        case (10) "a";
        case (11) "b";
        case (12) "c";
        case (13) "d";
        case (14) "e";
        case (15) "f";
        case (_) "0";
      }) # (switch (low) {
        case (0) "0";
        case (1) "1";
        case (2) "2";
        case (3) "3";
        case (4) "4";
        case (5) "5";
        case (6) "6";
        case (7) "7";
        case (8) "8";
        case (9) "9";
        case (10) "a";
        case (11) "b";
        case (12) "c";
        case (13) "d";
        case (14) "e";
        case (15) "f";
        case (_) "0";
      });
    };
    result
  };

  // Ledger deposit verification and transfer functions
  public func verifyChallengeDepositICP(id : ChallengeId, expectedAmount : Nat) : async Bool {
    switch (challenges.get(id)) {
      case null { return false };
      case (?challenge) {
        // Get the deposit subaccount for this challenge
        let depositSubaccount = subFromText(id);
        
        // Convert expected amount to ICP decimals (8 decimals)
        let expectedAmountInE8s = Nat64.fromNat(expectedAmount * 100_000_000);
        
        // Query the ICP ledger for the balance in the challenge subaccount
        try {
          let accountBalance = await icpLedgerActor().account_balance({ account = depositSubaccount });
          accountBalance.e8s >= expectedAmountInE8s
        } catch (_) { false }
      }
    }
  };

  public func verifyChallengeDepositICRC(id : ChallengeId, tokenId : Text, expectedAmount : Nat) : async Bool {
    switch (challenges.get(id)) {
      case null { return false };
      case (?challenge) {
        // Check if token is supported
        if (not isTokenSupported(tokenId)) { return false };
        
        // Get the deposit address for this challenge
        let depositAddress = await getChallengeDepositAddressICRC(id, tokenId);
        
        // Parse the deposit address to get principal and subaccount
        let parts = Text.split(depositAddress, #char '/');
        var principalText = "";
        var subaccountHex = "";
        var currentPart = 0;
        var foundPrincipal = false;
        
        for (part in parts) {
          if (part == "icrc:") { currentPart := 1 } 
          else if (currentPart == 1 and part != "") { 
            principalText := part;
            currentPart := 2; 
            foundPrincipal := true;
          }
          else if (currentPart == 2 and part != "") { 
            subaccountHex := part;
            currentPart := 3; 
          }
        };
        
        if (not foundPrincipal or subaccountHex == "") { return false };
        
        let ownerPrincipal = Principal.fromText(principalText);
        let subaccount = hexDecode(subaccountHex);
        
        // Convert expected amount to token decimals
        let expectedAmountInDecimals = convertToTokenDecimals(expectedAmount, tokenId);
        
        // Query the ledger for the actual balance
        switch (icrcLedgers.get(tokenId)) {
          case (?ledger) {
            try {
              let actualBalance = await ledger.icrc1_balance_of({ owner = ownerPrincipal; subaccount = ?subaccount });
              actualBalance >= expectedAmountInDecimals
            } catch (_) { false }
          };
          case null false;
        }
      }
    }
  };

  public shared({ caller }) func transferChallengePrizeICP(id : ChallengeId, winner : Address, amount : Nat) : async Bool {
    // DEPRECATED payout path (audit): legacy account-id transfers were
    // unauthenticated and paid to an incorrect account. Admin-only now; prefer
    // distributeChallengePrizeNativeICP.
    if (not isAdminCaller(caller)) { return false };
    switch (challenges.get(id)) {
      case null { return false };
      case (?challenge) {
        // Convert amount to ICP decimals (8 decimals)
        let amountInE8s = Nat64.fromNat(amount * 100_000_000);
        
        // Get the challenge's deposit subaccount
        let challengeSubaccount = subFromText(id);
        
        // Parse winner address to get principal
        // For ICP, we expect the winner address to be a principal
        let winnerPrincipal = Principal.fromText(winner);
        
        // Convert principal to account identifier (32 bytes)
        // Pay the winner's main ICRC-1 account. Do not fabricate a legacy
        // account-id from principal bytes.
        try {
          let result = await icrc1LedgerActor().icrc1_transfer({
            from_subaccount = ?Blob.fromArray(challengeSubaccount);
            to = { owner = winnerPrincipal; subaccount = null };
            amount = Nat64.toNat(amountInE8s);
            fee = ?10_000;
            memo = null;
            created_at_time = null;
          });
          switch (result) { case (#Ok(_)) { true }; case (#Err(_)) { false } }
        } catch (_) { false }
      }
    }
  };

  public shared({ caller }) func transferChallengePrizeICRC(id : ChallengeId, tokenId : Text, winner : Address, amount : Nat) : async Bool {
    // DEPRECATED payout path (audit) — admin-only; prefer distributeChallengePrizeNativeICP.
    if (not isAdminCaller(caller)) { return false };
    switch (challenges.get(id)) {
      case null { return false };
      case (?challenge) {
        // Check if token is supported
        if (not isTokenSupported(tokenId)) { return false };
        
        // Convert amount to token decimals
        let amountInDecimals = convertToTokenDecimals(amount, tokenId);
        
        // Get token info for fee
        switch (supportedTokens.get(tokenId)) {
          case (?tokenInfo) {
            // Parse winner address to get principal and subaccount
            let winnerParts = Text.split(winner, #char '/');
            var winnerPrincipalText = "";
            var winnerSubaccountHex = "";
            var currentPart = 0;
            var foundWinnerPrincipal = false;
            
            for (part in winnerParts) {
              if (part == "icrc:") { currentPart := 1 } 
              else if (currentPart == 1 and part != "") { 
                winnerPrincipalText := part;
                currentPart := 2; 
                foundWinnerPrincipal := true;
              }
              else if (currentPart == 2 and part != "") { 
                winnerSubaccountHex := part;
                currentPart := 3; 
              }
            };
            
            if (not foundWinnerPrincipal) { return false };
            
            let winnerPrincipal = Principal.fromText(winnerPrincipalText);
            let winnerSubaccount = if (winnerSubaccountHex == "") { null } else { ?hexDecode(winnerSubaccountHex) };
            
            // Get the challenge's deposit subaccount
            let challengeSubaccount = subFromText(id);
            
            // Transfer tokens from challenge subaccount to winner
            switch (icrcLedgers.get(tokenId)) {
              case (?ledger) {
                try {
                  let result = await ledger.icrc1_transfer({
                    from_subaccount = ?challengeSubaccount;
                    to = { owner = winnerPrincipal; subaccount = winnerSubaccount };
                    amount = amountInDecimals;
                    fee = ?tokenInfo.fee;
                    memo = null;
                    created_at_time = ?Nat64.fromNat(Int.abs(Time.now()));
                  });
                  true // For now, assume success since we can't pattern match on the result type
                } catch (_) { false }
              };
              case null false;
            }
          };
          case null false;
        }
      }
    }
  };

  public query func getChallengeDepositAddressICP(id : ChallengeId) : async Text { 
    let subaccount = subFromText(id);
    let principal = Principal.fromActor(Gamerholic);
    "icp://" # Principal.toText(principal) # "/" # hexEncode(subaccount)
  };
  
  public query func getChallengeDepositAddressICRC(id : ChallengeId, tokenId : Text) : async Text { 
    let subaccount = subFromText(id);
    let principal = Principal.fromActor(Gamerholic);
    "icrc://" # tokenId # "/" # Principal.toText(principal) # "/" # hexEncode(subaccount)
  };
  public query func getChallengeAccountOwner(_id : ChallengeId) : async Text {
    Principal.toText(Principal.fromActor(Gamerholic))
  };

  // Derive a deterministic 32-byte subaccount from text
  func subFromText(t : Text) : [Nat8] {
    let hash = Blob.toArray(Text.encodeUtf8(t));
    let padded = Array.tabulate<Nat8>(32, func(i) {
      if (i < hash.size()) { hash[i] } else { 0 }
    });
    padded
  };


  // Funding state tracking
  transient var challengeFunding = HashMap.HashMap<ChallengeId, { challengerFunded: Bool; opponentFunded: Bool }>(256, Text.equal, Text.hash);
  transient var tournamentPayments = HashMap.HashMap<TournamentId, [Address]>(256, Text.equal, Text.hash);

  public query func getChallengeFundedState(id : ChallengeId) : async { challengerFunded: Bool; opponentFunded: Bool } {
    switch (challengeFunding.get(id)) {
      case (?s) s;
      case null { { challengerFunded = false; opponentFunded = false } };
    }
  };

  public query func getTournamentPaid(id : TournamentId, addr : Address) : async Bool {
    switch (tournamentPayments.get(id)) {
      case (?xs) {
        for (a in xs.vals()) { if (a == addr) { return true } };
        false
      };
      case null false;
    }
  };

  // WICP debit helpers (ICRC-2 transfer_from)
  public func debitChallengeWICP(id : ChallengeId, from : Principal, amount : Nat) : async Bool {
    if (not isTokenSupported("WICP")) { return false };
    let amt = convertToTokenDecimals(amount, "WICP");
    let sub = subFromText(id);
    ignore ensureIcrcLedgerActor("WICP");
    switch (supportedTokens.get("WICP")) {
      case (?info) {
        switch (icrcLedgers.get("WICP")) {
          case (?ledger) {
            try {
              let res = await ledger.icrc2_transfer_from({
                from = { owner = from; subaccount = null };
                to = { owner = Principal.fromActor(Gamerholic); subaccount = ?sub };
                amount = amt;
                fee = ?info.fee;
                memo = ?ledgerMemo(id);
                created_at_time = ?Nat64.fromNat(Int.abs(Time.now()));
                spender_subaccount = null
              });
              challengeFunding.put(id, { challengerFunded = true; opponentFunded = switch (challengeFunding.get(id)) { case (?s) s.opponentFunded; case null false } });
              true
            } catch (_) { false }
          };
          case null false;
        }
      };
      case null false;
    }
  };

  public func debitChallengeOpponentWICP(id : ChallengeId, from : Principal, amount : Nat) : async Bool {
    if (not isTokenSupported("WICP")) { return false };
    let amt = convertToTokenDecimals(amount, "WICP");
    let sub = subFromText(id);
    ignore ensureIcrcLedgerActor("WICP");
    switch (supportedTokens.get("WICP")) {
      case (?info) {
        switch (icrcLedgers.get("WICP")) {
          case (?ledger) {
            try {
              let res = await ledger.icrc2_transfer_from({
                from = { owner = from; subaccount = null };
                to = { owner = Principal.fromActor(Gamerholic); subaccount = ?sub };
                amount = amt;
                fee = ?info.fee;
                memo = ?ledgerMemo(id # "_opp");
                created_at_time = ?Nat64.fromNat(Int.abs(Time.now()));
                spender_subaccount = null
              });
              let prev = switch (challengeFunding.get(id)) { case (?s) s; case null { { challengerFunded = false; opponentFunded = false } } };
              challengeFunding.put(id, { challengerFunded = prev.challengerFunded; opponentFunded = true });
              true
            } catch (_) { false }
          };
          case null false;
        }
      };
      case null false;
    }
  };

  public func debitTournamentWICP(id : TournamentId, from : Principal, amount : Nat) : async Bool {
    if (not isTokenSupported("WICP")) { return false };
    let amt = convertToTokenDecimals(amount, "WICP");
    let sub = subFromText(id);
    ignore ensureIcrcLedgerActor("WICP");
    switch (supportedTokens.get("WICP")) {
      case (?info) {
        switch (icrcLedgers.get("WICP")) {
          case (?ledger) {
            try {
              let res = await ledger.icrc2_transfer_from({
                from = { owner = from; subaccount = null };
                to = { owner = Principal.fromActor(Gamerholic); subaccount = ?sub };
                amount = amt;
                fee = ?info.fee;
                memo = ?ledgerMemo(id);
                created_at_time = ?Nat64.fromNat(Int.abs(Time.now()));
                spender_subaccount = null
              });
              let list = switch (tournamentPayments.get(id)) { case (?xs) xs; case null [] };
              tournamentPayments.put(id, Array.append<Address>(list, [Principal.toText(from)]));
              true
            } catch (_) { false }
          };
          case null false;
        }
      };
      case null false;
    }
  };

  public func debitDonationWICP(from : Principal, amount : Nat, memoText : Text) : async Bool {
    if (not isTokenSupported("WICP")) { return false };
    let amt = convertToTokenDecimals(amount, "WICP");
    let sub = subFromText("treasury_wicp");
    ignore ensureIcrcLedgerActor("WICP");
    switch (supportedTokens.get("WICP")) {
      case (?info) {
        switch (icrcLedgers.get("WICP")) {
          case (?ledger) {
            try {
              let res = await ledger.icrc2_transfer_from({
                from = { owner = from; subaccount = null };
                to = { owner = Principal.fromActor(Gamerholic); subaccount = ?sub };
                amount = amt;
                fee = ?info.fee;
                memo = ?ledgerMemo(memoText);
                created_at_time = ?Nat64.fromNat(Int.abs(Time.now()));
                spender_subaccount = null
              });
              let _txId = recordTreasuryTransaction(#Deposit, "WICP", amount, ?Principal.toText(from), null, null, null, "WICP donation");
              true
            } catch (_) { false }
          };
          case null false;
        }
      };
      case null false;
    }
  };

  // Tournament settlements
  transient var settlementsT = HashMap.HashMap<TournamentId, Settlement>(128, Text.equal, Text.hash);
  transient var settlementsCh = HashMap.HashMap<ChallengeId, Settlement>(256, Text.equal, Text.hash);
  transient var hostEarnings = HashMap.HashMap<Address, Nat>(256, Text.equal, Text.hash);
  transient var tournamentRounds = HashMap.HashMap<TournamentId, [[ChallengeId]]>(64, Text.equal, Text.hash);
  /// CBL Tournys: rounds → matches, each match is a fixture challenge id.
  /// Kept separate from `tournamentRounds` because the legacy structure cannot
  /// represent a round (it mixes rounds and matches).
  transient var cblBracketRounds = HashMap.HashMap<TournamentId, [[ChallengeId]]>(32, Text.equal, Text.hash);
  /// "tid#round#position" → recorded winner (one write per fixture).
  transient var cblFixtureWinners = HashMap.HashMap<Text, Address>(256, Text.equal, Text.hash);
  /// "tid#round#position" → court match id the fixture was reported from.
  transient var cblFixtureReceipts = HashMap.HashMap<Text, Text>(256, Text.equal, Text.hash);
  /// "tid#round" → next round is being created (guards the awaits below).
  transient var cblRoundLocks = HashMap.HashMap<Text, Bool>(64, Text.equal, Text.hash);
  transient var tournamentSeeds = HashMap.HashMap<TournamentId, [(Address, Nat)]>(64, Text.equal, Text.hash);
  transient var tournamentBracketPositions = HashMap.HashMap<TournamentId, [(Address, ?ChallengeId, ?Address)]>(64, Text.equal, Text.hash);
  transient var tournamentBracketSeeds = HashMap.HashMap<TournamentId, [(Address, Nat)]>(64, Text.equal, Text.hash);
  transient var tournamentBracketProgression = HashMap.HashMap<TournamentId, [(Nat, Nat, Nat)]>(64, Text.equal, Text.hash); // (round, position, nextRoundPosition)

  // Monitoring and Operations Data Structures
  transient let systemMetrics = HashMap.HashMap<Text, SystemMetrics>(1, Text.equal, Text.hash);
  transient let performanceMetrics = HashMap.HashMap<Text, PerformanceMetrics>(1, Text.equal, Text.hash);
  transient let systemAlerts = HashMap.HashMap<Text, SystemAlert>(256, Text.equal, Text.hash);
  transient let systemAlertList = Buffer.Buffer<SystemAlert>(10);
  transient let userActivityLog = HashMap.HashMap<Address, [(Nat64, Text)]>(256, Text.equal, Text.hash); // (timestamp, activity)
  transient let systemStartTime = Nat64.fromNat(Int.abs(Time.now()));
  transient let challengeCompletionTimes = Buffer.Buffer<Nat64>(100);
  transient let tournamentCompletionTimes = Buffer.Buffer<Nat64>(50);

  /// On-chain resolution proof: ask the betable market_factory (update accessor) whether
  /// the linked market is actually #resolved before the host flag can unlock prize pots.
  /// A host flag alone is never trusted for real money.
  private func betableMarketIsResolved(marketId : Text) : async Bool {
    if (Text.size(marketId) == 0) { return true };
    let Factory = actor (betableMarketFactoryId) : BetableMarketFactory;
    try {
      await Factory.esports_market_resolved(marketId)
    } catch (_) {
      // Factory unreachable or market unknown — do NOT unlock the claim.
      false
    }
  };

  /// When a tournament/challenge has a betable market, prize claim is blocked until host marks
  /// the market settled (market must be #resolved on betable first — FE enforces + this flag).
  /// Auth: recorded creator principal (msg.caller at create) or admin; legacy entities
  /// (no principal record) fall back to the stored creator text (`who`).
  public shared({ caller }) func markBetableSettled(entityId : Text, who : Address, settled : Bool) : async Bool {
    // entityId = tournament id or challenge id
    switch (tournaments.get(entityId)) {
      case (?t) {
        let hostOk = switch (tourCreatorGet(entityId)) {
          case (?hp) { Principal.equal(hp, caller) };
          case null { t.creator == who };
        };
        if (not isAdminCaller(caller) and not hostOk) { return false };
        if (not t.betable) { return false };
        if (settled and not (await betableMarketIsResolved(t.marketId))) { return false };
        betableSettledPut(entityId, settled);
        return true;
      };
      case null {};
    };
    switch (challenges.get(entityId)) {
      case (?c) {
        let creatorOk = switch (challengeCreatorGet(entityId)) {
          case (?cp) { Principal.equal(cp, caller) };
          case null { c.creator == who };
        };
        // The opponent may also open a market for a heads-up match — let the recorded
        // opponent mark settled too (legacy: any participant text).
        let opponentOk = switch (challengeOpponentGet(entityId)) {
          case (?op) { Principal.equal(op, caller) };
          case null { c.opponent == who and c.opponent != "" };
        };
        if (not isAdminCaller(caller) and not creatorOk and not opponentOk) { return false };
        if (not c.betable) { return false };
        if (settled and not (await betableMarketIsResolved(c.marketId))) { return false };
        betableSettledPut(entityId, settled);
        true
      };
      case null { false };
    }
  };

  public query func isBetableSettled(entityId : Text) : async Bool {
    switch (betableSettledGet(entityId)) {
      case (?v) { v };
      case null {
        // No market → treat as settled (claim not blocked by betable)
        switch (tournaments.get(entityId)) {
          case (?t) { not t.betable or t.marketId == "" };
          case null {
            switch (challenges.get(entityId)) {
              case (?c) { not c.betable or c.marketId == "" };
              case null { true };
            }
          };
        }
      };
    }
  };

  private func requireBetableSettled(entityId : Text, betable : Bool, marketId : Text) : Bool {
    if (not betable or marketId == "") { return true };
    switch (betableSettledGet(entityId)) {
      case (?true) { true };
      case _ { false };
    }
  };

  public shared({ caller }) func claimTournament(id : TournamentId, pot : Nat, winner : Address, serviceFee : Nat) : async Bool {
    switch (tournaments.get(id)) {
      case null { return false };
      case (?t) {
        // Team-entry brackets must use claimTournamentTeam
        if (t.teamEntry) { return false };
        if (t.status != 2 and t.status != 3) { return false }; // live completed or claimable
        // Block prize claim until betable market is marked settled
        if (not requireBetableSettled(id, t.betable, t.marketId)) { return false };
        // Single-shot claim (mirrors the team path)
        switch (settlementsT.get(id)) {
          case (?s) { if (s.claimed) { return false } };
          case null {};
        };
        // Auth: recorded host principal or a joined player or admin (legacy: creator text)
        let hostOpt = tourCreatorGet(id);
        let isHost = switch (hostOpt) {
          case (?hp) { Principal.equal(hp, caller) };
          case null { Principal.toText(caller) == t.creator };
        };
        let isPlayer = hasJoined(id, caller) or hasPrincipalIn("tour:" # id, caller);
        if (not isAdminCaller(caller) and not isHost and not isPlayer) { return false };
        // Winner must be a registered participant of this tournament
        let participants = switch (tournamentParticipants.get(id)) { case (?xs) xs; case null [] };
        if (participants.size() == 0) { return false };
        var foundWinner = false;
        for (p in participants.vals()) {
          if (p == winner) { foundWinner := true };
        };
        if (not foundWinner and not isAdminCaller(caller)) { return false };
        // Do not trust a client pot above the actual escrow balance.
        let ledger = icrc1LedgerActor();
        let escrowBalance = await ledger.icrc1_balance_of({
          owner = Principal.fromActor(Gamerholic);
          subaccount = ?subaccountForTournament(id);
        });
        let usePot = if (pot > escrowBalance) { escrowBalance } else { pot };

        let settlement = computeSettlement(usePot, platformFeeRate);
        // Host fee from tournament hostFeeBps applied on pot before platform rake path
        let hostCut = (usePot * t.hostFeeBps) / 10000;
        let afterHost = if (usePot > hostCut) { usePot - hostCut } else { 0 };
        // platformFeeRate is kept in sync with tournamentPlatformFeeBps (whole %)
        let settlement2 = computeSettlement(afterHost, platformFeeRate);
        
        // Record treasury transactions for immutable audit trail
        let txId1 = recordTreasuryTransaction(
          #RakeCollection,
          t.payToken,
          settlement2.rake,
          ?t.creator,
          null,
          null,
          ?id,
          "Rake collected from tournament " # id
        );
        
        let txId2 = recordTreasuryTransaction(
          #PrizeDistribution,
          t.payToken,
          settlement2.pot,
          null,
          ?winner,
          null,
          ?id,
          "Prize distributed to winner of tournament " # id
        );

        ignore txId1;
        ignore txId2;
        ignore serviceFee;
        ignore settlement;
        
        // Allocate cycles from rake (60% of rake goes to cycles)
        let cyclesFromRake = (settlement2.rake * 60) / 100;
        let _ = await allocateCycles(Principal.fromActor(Gamerholic), id, cyclesFromRake);
        
        // Update earnings tracking for tournament winner
        updateGamerEarnings(winner, true, true, settlement2.pot, t.payToken); // Winner earnings
        if (hostCut > 0) {
          updateGamerEarnings(t.creator, true, true, hostCut, t.payToken);
        };
        
        // Update tournament statistics for winner
        switch (gamers.get(winner)) {
          case (?gamer) {
            gamers.put(winner, { gamer with tournamentWins = gamer.tournamentWins + 1 });
          };
          case null {};
        };
        
        // Update losses for all participants who paid entry fees
        switch (tournamentParticipants.get(id)) {
          case (?allParticipants) {
            for (participant in allParticipants.vals()) {
              if (participant != winner) {
                updateGamerEarnings(participant, true, false, t.entryFee, t.payToken); // Participant losses (entry fee)
                
                // Update tournament statistics for participants
                switch (gamers.get(participant)) {
                  case (?gamer) {
                    gamers.put(participant, { gamer with tournamentLosses = gamer.tournamentLosses + 1 });
                  };
                  case null {};
                };
              };
            };
          };
          case null {};
        };
        
        settlementsT.put(id, { settlement2 with winner = winner; claimed = true });
        tournaments.put(id, { t with status = 3 });
        true
      }
    }
  };

  /// Preview team claim: each member's % of team prize pool (assigned at invite / setTeamWinSplits).
  public query func previewTeamTournamentClaim(
    id : TournamentId,
    pot : Nat,
    winningTeamId : TeamId,
  ) : async ?TeamClaimPreview {
    switch (tournaments.get(id)) {
      case null { null };
      case (?t) {
        if (not t.teamEntry) { return null };
        let hostCut = (pot * t.hostFeeBps) / 10000;
        let afterHost = if (pot > hostCut) { pot - hostCut } else { 0 };
        // Platform rake on remainder (admin tournamentPlatformFeeBps)
        let rake = (afterHost * tournamentPlatformFeeBps) / 10000;
        let teamPrize = if (afterHost > rake) { afterHost - rake } else { 0 };
        let splits = getTeamSplits(winningTeamId);
        let totalBps = teamSplitsTotal(splits);
        var lines : [TeamClaimLine] = [];
        for (s in splits.vals()) {
          let amt = if (totalBps == 10000) {
            (teamPrize * s.winSplitBps) / 10000
          } else { 0 };
          lines := Array.append(lines, [{
            member = s.member;
            winSplitBps = s.winSplitBps;
            amount = amt;
          }]);
        };
        ?{
          pot = pot;
          hostFeeBps = t.hostFeeBps;
          hostCut = hostCut;
          platformRake = rake;
          teamPrizePool = teamPrize;
          teamId = winningTeamId;
          lines = lines;
          splitsValid = totalBps == 10000;
          splitsTotalBps = totalBps;
        }
      };
    }
  };

  /// Claim team tournament: host cut + platform rake, then each roster member gets their win-split % of the team pool.
  public shared({ caller }) func claimTournamentTeam(
    id : TournamentId,
    pot : Nat,
    winningTeamId : TeamId,
    _serviceFee : Nat,
  ) : async Bool {
    switch (tournaments.get(id)) {
      case null { return false };
      case (?t) {
        if (not t.teamEntry) { return false };
        if (t.status != 2 and t.status != 3) { return false };
        if (not requireBetableSettled(id, t.betable, t.marketId)) { return false };
        switch (settlementsT.get(id)) {
          case (?s) { if (s.claimed) { return false } };
          case null {};
        };
        // Auth: recorded host principal or admin (legacy: creator text match)
        let hostOpt = tourCreatorGet(id);
        let isHost = switch (hostOpt) {
          case (?hp) { Principal.equal(hp, caller) };
          case null { Principal.toText(caller) == t.creator };
        };
        if (not isAdminCaller(caller) and not isHost) { return false };
        // Winning team must exist and be active
        switch (teams.get(winningTeamId)) {
          case null { return false };
          case (?team) {
            if (not team.isActive) { return false };
          };
        };
        let splits = getTeamSplits(winningTeamId);
        let totalBps = teamSplitsTotal(splits);
        if (totalBps != 10000) { return false }; // must be fully allocated
        if (splits.size() == 0) { return false };

        // Do not trust a client pot above the actual escrow balance.
        let ledger = icrc1LedgerActor();
        let escrowBalance = await ledger.icrc1_balance_of({
          owner = Principal.fromActor(Gamerholic);
          subaccount = ?subaccountForTournament(id);
        });
        let usePot = if (pot > escrowBalance) { escrowBalance } else { pot };

        let hostCut = (usePot * t.hostFeeBps) / 10000;
        let afterHost = if (usePot > hostCut) { usePot - hostCut } else { 0 };
        let rake = (afterHost * tournamentPlatformFeeBps) / 10000;
        let teamPrize = if (afterHost > rake) { afterHost - rake } else { 0 };

        ignore recordTreasuryTransaction(
          #RakeCollection,
          t.payToken,
          rake,
          ?t.creator,
          null,
          null,
          ?id,
          "Rake from team tournament " # id
        );

        // Pay each member their assigned %
        for (s in splits.vals()) {
          let amt = (teamPrize * s.winSplitBps) / 10000;
          if (amt > 0) {
            ignore recordTreasuryTransaction(
              #PrizeDistribution,
              t.payToken,
              amt,
              null,
              ?s.member,
              null,
              ?id,
              "Team split " # Nat.toText(s.winSplitBps) # "bps · " # winningTeamId # " · " # id
            );
            updateGamerEarnings(s.member, true, true, amt, t.payToken);
          };
        };

        if (hostCut > 0) {
          ignore recordTreasuryTransaction(
            #PrizeDistribution,
            t.payToken,
            hostCut,
            null,
            ?t.creator,
            null,
            ?id,
            "Host fee team tournament " # id
          );
          updateGamerEarnings(t.creator, true, true, hostCut, t.payToken);
        };

        // Mark team win
        await updateTeamStats(winningTeamId, true, teamPrize);
        tournamentWinningTeam.put(id, winningTeamId);

        let settlement = {
          pot = teamPrize;
          rakePercent = platformFeeRate;
          rake = rake;
          winner = winningTeamId; // team id stored as winner key for team claims
          claimed = true;
        };
        settlementsT.put(id, settlement);
        tournaments.put(id, { t with status = 3 });
        true
      };
    }
  };

  public query func getTournamentWinningTeam(id : TournamentId) : async ?TeamId {
    tournamentWinningTeam.get(id)
  };

  public query func getTournamentSettlement(id : TournamentId) : async ?Settlement { settlementsT.get(id) };
  public query func getHostEarnings(a : Address) : async Nat { switch (hostEarnings.get(a)) { case (?x) x; case null 0 } };
  
  // Tournament bracket management
  public func setTournamentBracket(id : TournamentId, bracket : [Address]) : async Bool {
    tournamentBracket.put(id, bracket);
    true
  };
  
  public query func getTournamentRounds(id : TournamentId) : async [[ChallengeId]] { 
    switch (tournamentRounds.get(id)) { case (?r) r; case null [] } 
  };
  
  public query func getTournamentWinners(id : TournamentId) : async [Address] { 
    switch (tournamentWinners.get(id)) { case (?w) w; case null [] } 
  };
  
  public query func getTournamentChildEscrows(id : TournamentId) : async [ChallengeId] { 
    switch (tournamentChildEscrows.get(id)) { case (?c) c; case null [] } 
  };
  
  public query func getTournamentStatus(id : TournamentId) : async Text {
    switch (tournaments.get(id)) {
      case null { "not_found" };
      case (?t) {
        switch (t.status) {
          case (0) "cancelled";
          case (1) "open";
          case (2) "in_progress";
          case (3) "completed";
          case (_) "unknown";
        }
      }
    }
  };
  
  public query func getTournamentBracketState(id : TournamentId) : async {
    status : Text;
    currentRound : Nat;
    totalRounds : Nat;
    participants : [Address];
    winners : [Address];
    seeds : [(Address, Nat)];
  } {
    switch (tournaments.get(id)) {
      case null {
        return {
          status = "not_found";
          currentRound = 0;
          totalRounds = 0;
          participants = [];
          winners = [];
          seeds = [];
        }
      };
      case (?t) {
        let participants = switch (tournamentParticipants.get(id)) { case (?xs) xs; case null [] };
        let winners = switch (tournamentWinners.get(id)) { case (?xs) xs; case null [] };
        let rounds = switch (tournamentRounds.get(id)) { case (?xs) xs; case null [] };
        let seeds = switch (tournamentBracketSeeds.get(id)) { case (?s) s; case null [] };
        
        return {
          status = switch (t.status) {
            case (0) "cancelled";
            case (1) "open";
            case (2) "in_progress";
            case (3) "completed";
            case (_) "unknown";
          };
          currentRound = rounds.size();
          totalRounds = if (participants.size() > 1) { 
            var rounds = 0;
            var players = participants.size();
            while (players > 1) {
              players := players / 2 + (players % 2);
              rounds := rounds + 1;
            };
            rounds
          } else { 0 };
          participants = participants;
          winners = winners;
          seeds = seeds;
        }
      }
    }
  };

  // Tournament deposit verification functions
  public func verifyTournamentDepositICP(id : TournamentId, expectedAmount : Nat) : async Bool {
    switch (tournaments.get(id)) {
      case null { return false };
      case (?tournament) {
        // Get the deposit subaccount for this tournament
        let depositSubaccount = subFromText(id);
        
        // Convert expected amount to ICP decimals (8 decimals)
        let expectedAmountInE8s = Nat64.fromNat(expectedAmount * 100_000_000);
        
        // Query the ICP ledger for the balance in the tournament subaccount
        try {
          let accountBalance = await icpLedgerActor().account_balance({ account = depositSubaccount });
          accountBalance.e8s >= expectedAmountInE8s
        } catch (_) { false }
      }
    }
  };

  public func verifyTournamentDepositICRC(id : TournamentId, tokenId : Text, expectedAmount : Nat) : async Bool {
    switch (tournaments.get(id)) {
      case null { return false };
      case (?tournament) {
        // Check if token is supported
        if (not isTokenSupported(tokenId)) { return false };
        
        // Get the deposit address for this tournament
        let depositAddress = await getTournamentDepositAddressICRC(id, tokenId);
        
        // Parse the deposit address to get principal and subaccount
        let parts = Text.split(depositAddress, #char '/');
        var principalText = "";
        var subaccountHex = "";
        var currentPart = 0;
        var foundPrincipal = false;
        
        for (part in parts) {
          if (part == "icrc:") { currentPart := 1 } 
          else if (currentPart == 1 and part != "") { 
            principalText := part;
            currentPart := 2; 
            foundPrincipal := true;
          }
          else if (currentPart == 2 and part != "") { 
            subaccountHex := part;
            currentPart := 3; 
          }
        };
        
        if (not foundPrincipal or subaccountHex == "") { return false };
        
        let ownerPrincipal = Principal.fromText(principalText);
        let subaccount = hexDecode(subaccountHex);
        
        // Convert expected amount to token decimals
        let expectedAmountInDecimals = convertToTokenDecimals(expectedAmount, tokenId);
        
        // Query the ledger for the actual balance
        switch (icrcLedgers.get(tokenId)) {
          case (?ledger) {
            try {
              let actualBalance = await ledger.icrc1_balance_of({ owner = ownerPrincipal; subaccount = ?subaccount });
              actualBalance >= expectedAmountInDecimals
            } catch (_) { false }
          };
          case null false;
        }
      }
    }
  };

  public shared({ caller }) func transferTournamentPrizeICP(id : TournamentId, winner : Address, amount : Nat) : async Bool {
    // DEPRECATED payout path (audit): legacy account-id transfers were
    // unauthenticated and paid to an incorrect account. Admin-only now; prefer
    // distributeTournamentPrizesNativeICP.
    if (not isAdminCaller(caller)) { return false };
    switch (tournaments.get(id)) {
      case null { return false };
      case (?tournament) {
        // Convert amount to ICP decimals (8 decimals)
        let amountInE8s = Nat64.fromNat(amount * 100_000_000);
        
        // Get the tournament's deposit subaccount
        let tournamentSubaccount = subFromText(id);
        
        // Parse winner address to get principal
        // For ICP, we expect the winner address to be a principal
        let winnerPrincipal = Principal.fromText(winner);
        
        // Convert principal to account identifier (32 bytes)
        // Pay the winner's main ICRC-1 account. Do not fabricate a legacy
        // account-id from principal bytes.
        try {
          let result = await icrc1LedgerActor().icrc1_transfer({
            from_subaccount = ?Blob.fromArray(tournamentSubaccount);
            to = { owner = winnerPrincipal; subaccount = null };
            amount = Nat64.toNat(amountInE8s);
            fee = ?10_000;
            memo = null;
            created_at_time = null;
          });
          switch (result) { case (#Ok(_)) { true }; case (#Err(_)) { false } }
        } catch (_) { false }
      }
    }
  };

  public shared({ caller }) func transferTournamentPrizeICRC(id : TournamentId, tokenId : Text, winner : Address, amount : Nat) : async Bool {
    // DEPRECATED payout path (audit) — admin-only; prefer distributeTournamentPrizesNativeICP.
    if (not isAdminCaller(caller)) { return false };
    switch (tournaments.get(id)) {
      case null { return false };
      case (?tournament) {
        // Check if token is supported
        if (not isTokenSupported(tokenId)) { return false };
        
        // Convert amount to token decimals
        let amountInDecimals = convertToTokenDecimals(amount, tokenId);
        
        // Get token info for fee
        switch (supportedTokens.get(tokenId)) {
          case (?tokenInfo) {
            // Parse winner address to get principal and subaccount
            let winnerParts = Text.split(winner, #char '/');
            var winnerPrincipalText = "";
            var winnerSubaccountHex = "";
            var currentPart = 0;
            var foundWinnerPrincipal = false;
            
            for (part in winnerParts) {
              if (part == "icrc:") { currentPart := 1 } 
              else if (currentPart == 1 and part != "") { 
                winnerPrincipalText := part;
                currentPart := 2; 
                foundWinnerPrincipal := true;
              }
              else if (currentPart == 2 and part != "") { 
                winnerSubaccountHex := part;
                currentPart := 3; 
              }
            };
            
            if (not foundWinnerPrincipal) { return false };
            
            let winnerPrincipal = Principal.fromText(winnerPrincipalText);
            let winnerSubaccount = if (winnerSubaccountHex == "") { null } else { ?hexDecode(winnerSubaccountHex) };
            
            // Get the tournament's deposit subaccount
            let tournamentSubaccount = subFromText(id);
            
            // Transfer tokens from tournament subaccount to winner
            switch (icrcLedgers.get(tokenId)) {
              case (?ledger) {
                try {
                  let result = await ledger.icrc1_transfer({
                    from_subaccount = ?tournamentSubaccount;
                    to = { owner = winnerPrincipal; subaccount = winnerSubaccount };
                    amount = amountInDecimals;
                    fee = ?tokenInfo.fee;
                    memo = null;
                    created_at_time = ?Nat64.fromNat(Int.abs(Time.now()));
                  });
                  true // For now, assume success since we can't pattern match on the result type
                } catch (_) { false }
              };
              case null false;
            }
          };
          case null false;
        }
      }
    }
  };

  public query func getTournamentDepositAddressICP(id : TournamentId) : async Text { 
    let subaccount = subFromText(id);
    let principal = Principal.fromActor(Gamerholic);
    "icp://" # Principal.toText(principal) # "/" # hexEncode(subaccount)
  };
  
  public query func getTournamentDepositAddressICRC(id : TournamentId, tokenId : Text) : async Text { 
    let subaccount = subFromText(id);
    let principal = Principal.fromActor(Gamerholic);
    "icrc://" # tokenId # "/" # Principal.toText(principal) # "/" # hexEncode(subaccount)
  };
  public query func getTournamentAccountOwner(_id : TournamentId) : async Text {
    Principal.toText(Principal.fromActor(Gamerholic))
  };

  // Tournament audit and transparency functions
  public query func getTournamentRefunds(id : TournamentId) : async [TournamentRefundLog] {
    switch (tournamentRefunds.get(id)) {
      case (?logs) logs;
      case null [];
    }
  };

  public query func getTournamentModeratorActions(id : TournamentId) : async [ModeratorActionLog] {
    switch (moderatorActions.get(id)) {
      case (?logs) logs;
      case null [];
    }
  };

  public func startTournament(id : TournamentId) : async Bool {
    switch (tournaments.get(id)) {
      case null { return false };
      case (?t) {
        if (t.status != 1) { return false }; // Not open
        let participants = switch (tournamentParticipants.get(id)) { case (?xs) xs; case null [] };
        if (participants.size() < 2) { return false }; // Need at least 2 participants
        
        // Initialize bracket system
        let bracketSize = nextPowerOfTwo(participants.size());
        var bracket : [Address] = [];
        
        // Seed participants into bracket positions
        for (i in Iter.range(0, bracketSize - 1)) {
          if (i < participants.size()) {
            bracket := Array.append(bracket, [participants[i]]);
          } else {
            bracket := Array.append(bracket, [""]);
          };
        };
        
        // Set up bracket positions tracking
        var positions : [(Address, ?ChallengeId, ?Address)] = [];
        for (player in bracket.vals()) {
          positions := Array.append(positions, [(player, null, null)]);
        };
        
        // Store bracket data
        tournamentBracket.put(id, bracket);
        tournamentBracketPositions.put(id, positions);
        tournamentBracketProgression.put(id, []);
        
        // Create initial pairings for first round
        let success = await createInitialPairings(id);
        if (not success) { return false };
        
        tournaments.put(id, { t with status = 2 }); // Set to in_progress
        true
      }
    }
  };
  
  public func createInitialPairings(id : TournamentId) : async Bool {
    let parts = switch (tournamentParticipants.get(id)) { case (?xs) xs; case null [] };
    if (parts.size() < 2) { return false };
    
    // Simple single-elimination bracket creation
    var pairings : [[ChallengeId]] = [];
    var i = 0;
    while (i < parts.size()) {
      let p1 = parts[i];
      let p2 = if (i + 1 < parts.size()) { parts[i + 1] } else { "" };
      
      if (p2 != "") {
        let challengeId = await createHeadsUpChallenge(p1, 1, p2, "tournament", id, "ICP", "Tournament match");
        pairings := Array.append<[ChallengeId]>(pairings, [[challengeId]]);
      };
      
      i := i + 2;
    };
    
    tournamentRounds.put(id, pairings);
    true
  };

  public func advanceTournament(id : TournamentId, winners : [Address]) : async Bool {
    let rounds = switch (tournamentRounds.get(id)) { case (?r) r; case null [] };
    let bracket = switch (tournamentBracket.get(id)) { case (?b) b; case null [] };
    let bracketPositions = switch (tournamentBracketPositions.get(id)) { case (?bp) bp; case null [] };
    let progression = switch (tournamentBracketProgression.get(id)) { case (?p) p; case null [] };
    
    if (winners.size() == 0) { return false };
    
    // Check SLA deadline
    switch (tournaments.get(id)) {
      case null { return false };
      case (?tournament) {
        let now = Nat64.fromNat(Int.abs(Time.now()));
        if (now > tournament.deadline) { return false }; // Past SLA deadline
      }
    };
    
    // Add current winners to tournament winners
    let currentWinners = switch (tournamentWinners.get(id)) { case (?w) w; case null [] };
    let updatedWinners = Array.append<Address>(currentWinners, winners);
    tournamentWinners.put(id, updatedWinners);
    
    // Update bracket positions with winners and challenge results
    var updatedPositions : [(Address, ?ChallengeId, ?Address)] = [];
    var currentRoundIndex = rounds.size();
    
    // Update positions with completed challenges and winners
    for (i in Iter.range(0, bracketPositions.size() - 1)) {
      let (player, challengeId, winner) = bracketPositions[i];
      
      // Check if this position corresponds to a completed match in current round
      if (i < winners.size() * 2 and player != "") {
        // Find the winner for this match
        let matchIndex = i / 2;
        if (matchIndex < winners.size()) {
          updatedPositions := Array.append<(Address, ?ChallengeId, ?Address)>(updatedPositions, [(player, challengeId, ?winners[matchIndex])]);
        } else {
          updatedPositions := Array.append<(Address, ?ChallengeId, ?Address)>(updatedPositions, [(player, challengeId, winner)]);
        };
      } else {
        updatedPositions := Array.append<(Address, ?ChallengeId, ?Address)>(updatedPositions, [(player, challengeId, winner)]);
      };
    };
    
    tournamentBracketPositions.put(id, updatedPositions);
    
    // If only one winner remains, tournament is complete
    if (winners.size() == 1) {
      switch (tournaments.get(id)) {
        case null { return false };
        case (?t) {
          tournaments.put(id, { t with status = 3 }); // Completed
          
          // Update final bracket position
          var finalPositions : [(Address, ?ChallengeId, ?Address)] = [];
          for (pos in updatedPositions.vals()) {
            if (pos.0 != "") {
              finalPositions := Array.append<(Address, ?ChallengeId, ?Address)>(finalPositions, [(pos.0, pos.1, ?winners[0])]);
            };
          };
          tournamentBracketPositions.put(id, finalPositions);
          
          true
        }
      }
    } else {
      // Create next round pairings with proper bracket progression
      var nextRound : [ChallengeId] = [];
      var nextRoundPositions : [(Address, ?ChallengeId, ?Address)] = [];
      var i = 0;
      
      // Create matches for next round
      while (i < winners.size()) {
        let p1 = winners[i];
        let p2 = if (i + 1 < winners.size()) { winners[i + 1] } else { "" };
        
        if (p2 != "") {
          let challengeId = await createHeadsUpChallenge(p1, 1, p2, "tournament", id, "ICP", "Tournament match");
          nextRound := Array.append<ChallengeId>(nextRound, [challengeId]);
          
          // Add to next round positions
          nextRoundPositions := Array.append<(Address, ?ChallengeId, ?Address)>(nextRoundPositions, [(p1, ?challengeId, null)]);
          nextRoundPositions := Array.append<(Address, ?ChallengeId, ?Address)>(nextRoundPositions, [(p2, ?challengeId, null)]);
        } else {
          // Player gets a bye to next round
          nextRoundPositions := Array.append<(Address, ?ChallengeId, ?Address)>(nextRoundPositions, [(p1, null, ?p1)]);
        };
        
        i := i + 2;
      };
      
      let updatedRounds = Array.append(rounds, [nextRound]);
      tournamentRounds.put(id, updatedRounds);
      
      // Update bracket positions for next round
      var finalBracketPositions : [(Address, ?ChallengeId, ?Address)] = [];
      
      // Keep existing positions but add next round positions
      for (pos in updatedPositions.vals()) {
        finalBracketPositions := Array.append<(Address, ?ChallengeId, ?Address)>(finalBracketPositions, [pos]);
      };
      
      // Add next round positions
      for (nextPos in nextRoundPositions.vals()) {
        finalBracketPositions := Array.append<(Address, ?ChallengeId, ?Address)>(finalBracketPositions, [nextPos]);
      };
      
      tournamentBracketPositions.put(id, finalBracketPositions);
      true
    }
  };

  // ============================================
  // CBL TOURNYS (platform tournament ↔ CBL fixtures)
  // ============================================

  /// Fixture key: tournament # round # position.
  func cblFixtureKey(id : TournamentId, round : Nat, position : Nat) : Text {
    id # "#" # Nat.toText(round) # "#" # Nat.toText(position)
  };

  func challengeStatusText(status : Nat) : Text {
    if (status == 1) { "open" }
    else if (status == 2) { "live" }
    else if (status == 3) { "scored" }
    else if (status == 4) { "settled" }
    else if (status == 5) { "disputed" }
    else if (status == 6) { "cancelled" }
    else { "closed" }
  };

  /// Start a CBL bracket for an open tournament (4 or 8 players, join order).
  /// The host or an admin starts it. This replaces the legacy startTournament
  /// path for CBL Tournys: the legacy round structure cannot represent a round.
  public shared({ caller }) func openCblBracket(id : TournamentId) : async Bool {
    let isHost = switch (tourCreatorGet(id)) {
      case (?h) { Principal.equal(h, caller) };
      case null { false };
    };
    if (not isHost and not isAdminCaller(caller)) { return false };
    let t = switch (tournaments.get(id)) {
      case (?t) t;
      case null { return false };
    };
    if (t.status != 1) { return false };
    switch (cblBracketRounds.get(id)) {
      case (?_) { return false };
      case null {};
    };
    let parts = switch (tournamentParticipants.get(id)) {
      case (?xs) xs;
      case null { [] };
    };
    if (parts.size() != 4 and parts.size() != 8) { return false };
    let openKey = id # "#open";
    switch (cblRoundLocks.get(openKey)) {
      case (?_) { return false };
      case null {};
    };
    cblRoundLocks.put(openKey, true);
    var round0 : [ChallengeId] = [];
    var i = 0;
    while (i < parts.size()) {
      let cid = await createHeadsUpChallenge(parts[i], 1, parts[i + 1], "tournament", id, "ICP", "Tournament match");
      round0 := Array.append(round0, [cid]);
      i := i + 2;
    };
    cblBracketRounds.put(id, [round0]);
    tournaments.put(id, { t with status = 2 });
    cblRoundLocks.delete(openKey);
    true
  };

  /// Record one CBL fixture's outcome and advance when its whole round is done.
  /// The winner is derived from the fixture's settled challenge — never from the
  /// caller — so any account may trigger it once the challenge has settled.
  public shared func reportCblFixture(
    id : TournamentId,
    round : Nat,
    position : Nat,
    matchId : Text,
  ) : async Bool {
    let rounds = switch (cblBracketRounds.get(id)) {
      case (?r) r;
      case null { return false };
    };
    if (round >= rounds.size()) { return false };
    let fixtures = rounds[round];
    if (position >= fixtures.size()) { return false };
    let cid = fixtures[position];
    let c = switch (challenges.get(cid)) {
      case (?c) c;
      case null { return false };
    };
    if (c.status != 4) { return false };
    let winner = scoreWinnerAddress(c);
    if (winner == "") { return false };
    let key = cblFixtureKey(id, round, position);
    switch (cblFixtureWinners.get(key)) {
      case (?w) { return w == winner };
      case null {};
    };
    cblFixtureWinners.put(key, winner);
    if (matchId != "") { cblFixtureReceipts.put(key, matchId) };

    var complete = true;
    for (pi in Iter.range(0, fixtures.size() - 1)) {
      if (cblFixtureWinners.get(cblFixtureKey(id, round, pi)) == null) {
        complete := false;
      };
    };
    if (not complete) { return true };

    if (fixtures.size() == 1) {
      switch (tournaments.get(id)) {
        case (?t) { tournaments.put(id, { t with status = 3 }) };
        case null {};
      };
      return true;
    };

    let lockKey = id # "#" # Nat.toText(round);
    switch (cblRoundLocks.get(lockKey)) {
      case (?_) { return false };
      case null {};
    };
    cblRoundLocks.put(lockKey, true);
    var next : [ChallengeId] = [];
    var i = 0;
    while (i < fixtures.size()) {
      let w1 = switch (cblFixtureWinners.get(cblFixtureKey(id, round, i))) {
        case (?w) w;
        case null { cblRoundLocks.delete(lockKey); return false };
      };
      let w2 = switch (cblFixtureWinners.get(cblFixtureKey(id, round, i + 1))) {
        case (?w) w;
        case null { cblRoundLocks.delete(lockKey); return false };
      };
      let nextId = await createHeadsUpChallenge(w1, 1, w2, "tournament", id, "ICP", "Tournament match");
      next := Array.append(next, [nextId]);
      i := i + 2;
    };
    // Another message may have advanced this round while we awaited.
    let current = switch (cblBracketRounds.get(id)) {
      case (?r) r;
      case null { [] };
    };
    if (current.size() == rounds.size()) {
      cblBracketRounds.put(id, Array.append(current, [next]));
    };
    cblRoundLocks.delete(lockKey);
    true
  };

  /// Bracket view for both surfaces: rounds of fixture challenges.
  public query func getCblBracket(id : TournamentId) : async CblBracketView {
    let rounds = switch (cblBracketRounds.get(id)) {
      case (?r) r;
      case null { [] };
    };
    var out : [[CblFixtureView]] = [];
    var champion : ?Address = null;
    if (rounds.size() > 0) {
      for (ri in Iter.range(0, rounds.size() - 1)) {
        let round = rounds[ri];
        var fixtures : [CblFixtureView] = [];
        for (pi in Iter.range(0, round.size() - 1)) {
          let cid = round[pi];
          let (p1, p2, st) = switch (challenges.get(cid)) {
            case (?c) { (c.creator, c.opponent, challengeStatusText(c.status)) };
            case null { ("", "", "missing") };
          };
          fixtures := Array.append<CblFixtureView>(fixtures, [{
            challengeId = cid;
            player1 = p1;
            player2 = p2;
            winner = cblFixtureWinners.get(cblFixtureKey(id, ri, pi));
            status = st;
          }]);
        };
        out := Array.append<[CblFixtureView]>(out, [fixtures]);
      };
      let lastRound = rounds[rounds.size() - 1];
      if (lastRound.size() == 1) {
        champion := cblFixtureWinners.get(cblFixtureKey(id, rounds.size() - 1, 0));
      };
    };
    { rounds = out; champion = champion }
  };

  // ============================================
  // ROOM FUNCTIONALITY FOR GROUP PLAY CHALLENGES
  // ============================================

  // Room Management Functions
  public shared({ caller }) func createRoom(
    creator : Address,
    name : Text,
    description : Text,
    gameTypes : [Text],
    console : Text,
    rules : Text,
    imageUrl : Text
  ) : async RoomId {
    let id : RoomId = "room-" # Nat.toText(Int.abs(Time.now()));
    let now = Nat64.fromNat(Int.abs(Time.now()));
    
    let room : RoomInfo = {
      id = id;
      name = name;
      creator = creator;
      description = description;
      gameTypes = gameTypes;
      console = console;
      rules = rules;
      imageUrl = imageUrl;
      members = [creator];
      memberCount = 1;
      createdAt = now;
      isActive = true;
    };
    
    rooms.put(id, room);
    roomChallenges.put(id, []);
    // Authoritative room host principal (host-cut payee on settle)
    roomCreatorPut(id, caller);
    id
  };

  public func joinRoom(roomId : RoomId, user : Address) : async Bool {
    switch (rooms.get(roomId)) {
      case (?room) {
        // Check if already a member
        for (member in room.members.vals()) {
          if (member == user) { return false };
        };
        
        let updatedMembers = Array.append<Address>(room.members, [user]);
        let updatedRoom = {
          room with
          members = updatedMembers;
          memberCount = room.memberCount + 1;
        };
        
        rooms.put(roomId, updatedRoom);
        true
      };
      case null false;
    }
  };

  public func leaveRoom(roomId : RoomId, user : Address) : async Bool {
    switch (rooms.get(roomId)) {
      case (?room) {
        if (room.creator == user) { return false }; // Creator can't leave
        
        let filteredMembers = Array.filter<Address>(room.members, func(m) { m != user });
        let updatedRoom = {
          room with
          members = filteredMembers;
          memberCount = room.memberCount - 1;
        };
        
        rooms.put(roomId, updatedRoom);
        true
      };
      case null false;
    }
  };

  public query func getRoomInfo(id : RoomId) : async ?RoomInfo { rooms.get(id) };

  public query func listRooms() : async [RoomInfo] {
    var result : [RoomInfo] = [];
    for ((_, room) in rooms.entries()) {
      if (room.isActive) {
        result := Array.append<RoomInfo>(result, [room]);
      };
    };
    result
  };

  /// Host updates room chrome (cover/profile image, name, games, topic).
  public func updateRoom(
    roomId : RoomId,
    who : Address,
    name : Text,
    description : Text,
    gameTypes : [Text],
    console : Text,
    rules : Text,
    imageUrl : Text,
  ) : async Bool {
    switch (rooms.get(roomId)) {
      case null { false };
      case (?room) {
        if (room.creator != who) { return false };
        if (Text.size(name) == 0) { return false };
        let updated : RoomInfo = {
          room with
          name = name;
          description = description;
          gameTypes = gameTypes;
          console = console;
          rules = rules;
          imageUrl = imageUrl;
        };
        rooms.put(roomId, updated);
        true
      };
    }
  };

  public query func getRoomChallenges(roomId : RoomId) : async [RoomChallengeInfo] {
    var result : [RoomChallengeInfo] = [];
    switch (roomChallenges.get(roomId)) {
      case (?challengeIds) {
        for (chalId in challengeIds.vals()) {
          switch (roomChallengeInfo.get(chalId)) {
            case (?info) result := Array.append<RoomChallengeInfo>(result, [info]);
            case null {};
          };
        };
      };
      case null {};
    };
    result
  };

  public query func getUserRooms(user : Address) : async [RoomInfo] {
    var result : [RoomInfo] = [];
    for ((_, room) in rooms.entries()) {
      for (member in room.members.vals()) {
        if (member == user) {
          result := Array.append<RoomInfo>(result, [room]);
        };
      };
    };
    result
  };
  
  // Query functions for room player statistics
  public query func getRoomPlayerStats(roomId : RoomId, player : Address) : async ?RoomPlayerStats {
    let key = roomId # ":" # player;
    roomPlayerStats.get(key)
  };
  
  public query func getPlayerRoomStats(player : Address) : async [RoomPlayerStats] {
    var result : [RoomPlayerStats] = [];
    switch (playerRoomStats.get(player)) {
      case (?roomIds) {
        for (rm in roomIds.vals()) {
          let key = rm # ":" # player;
          switch (roomPlayerStats.get(key)) {
            case (?stats) result := Array.append<RoomPlayerStats>(result, [stats]);
            case null {};
          };
        };
      };
      case null {};
    };
    result
  };
  
  public query func getRoomLeaderboard() : async [RoomLeaderboardEntry] {
    var result : [RoomLeaderboardEntry] = [];
    for ((_, entry) in roomLeaderboard.entries()) {
      result := Array.append<RoomLeaderboardEntry>(result, [entry]);
    };
    // Sort by totalEarnings descending - return as-is, frontend can sort
    result
  };
  
  public query func getPlayerLeaderboardEntry(player : Address) : async ?RoomLeaderboardEntry {
    roomLeaderboard.get(player)
  };
  
  public query func getPlayerRoomsList(player : Address) : async [RoomId] {
    switch (playerRoomStats.get(player)) {
      case (?rms) rms;
      case null [];
    }
  };

  // Room Challenge Functions
  public shared({ caller }) func createRoomChallenge(
    creator : Address,
    roomId : RoomId,
    gameType : Text,
    console : Text,
    maxPlayers : Nat,
    entryFee : Nat,
    rules : Text
  ) : async Text {
    // Verify room exists and creator is a member
    switch (rooms.get(roomId)) {
      case (?room) {
        var isMember = false;
        for (member in room.members.vals()) {
          if (member == creator) { isMember := true };
        };
        
        if (not isMember) { return "Error: Not a room member" };
        if (maxPlayers < 2 or maxPlayers > 8) { return "Error: Max players must be 2-8" };
        
        let id : ChallengeId = "rchal-" # Nat.toText(Int.abs(Time.now()));
        let now = Nat64.fromNat(Int.abs(Time.now()));
        
        // Host creates the table but is not auto-seated — they join like anyone else.
        let chalInfo : RoomChallengeInfo = {
          id = id;
          roomId = roomId;
          creator = creator;
          roomCreator = room.creator;
          gameType = gameType;
          console = console;
          maxPlayers = maxPlayers;
          entryFee = entryFee;
          payToken = "WICP";
          rules = rules;
          participants = [];
          participantCount = 0;
          status = 1;
          startedAt = 0;
          completedAt = 0;
          winner = "";
          prizePool = 0;
          createdAt = now;
          payoutTxId = "";
          payoutAmount = 0;
          platformFeeAmount = 0;
          roomHostFeeAmount = 0;
          treasuryAmount = 0;
          payoutTimestamp = 0;
        };
        
        roomChallengeInfo.put(id, chalInfo);
        
        let existingChals = switch (roomChallenges.get(roomId)) {
          case (?chals) chals;
          case null [];
        };
        roomChallenges.put(roomId, Array.append<ChallengeId>(existingChals, [id]));
        // Remember who actually created this table, independent of the display address.
        recordRoomSeat(id, "__table_creator__", caller);
        
        id
      };
      case null { return "Error: Room not found" };
    }
  };

  public shared({ caller }) func joinRoomChallenge(user : Address, challengeId : ChallengeId) : async Bool {
    switch (roomChallengeInfo.get(challengeId)) {
      case (?chal) {
        if (chal.status != 1) { return false };
        // Table cap (free-for-all maxPlayers)
        if (chal.participantCount >= chal.maxPlayers) { return false };
        // Paid tables only admit a caller that actually funded this seat.
        if (chal.entryFee > 0 and not hasPrincipalIn("rchal-funded:" # challengeId, caller)) { return false };
        // "__table_creator__" is the internal seat key that records the host
        // principal; a player must not be able to take it.
        if (user == "__table_creator__") { return false };
        
        for (p in chal.participants.vals()) {
          if (p == user) { return false };
        };
        
        switch (rooms.get(chal.roomId)) {
          case (?room) {
            var isMember = false;
            for (member in room.members.vals()) {
              if (member == user) { isMember := true };
            };
            if (not isMember) { return false };
          };
          case null { return false };
        };
        
        let updatedParticipants = Array.append<Address>(chal.participants, [user]);
        let updatedChal = {
          chal with
          participants = updatedParticipants;
          participantCount = chal.participantCount + 1;
          prizePool = chal.prizePool + chal.entryFee;
        };
        
        roomChallengeInfo.put(challengeId, updatedChal);
        // Record the principal that took this seat (winner-proof on payout)
        recordRoomSeat(challengeId, user, caller);
        true
      };
      case null false;
    }
  };

  /// Game host starts the FFA once every seat is filled (not auto-join host).
  public shared({ caller }) func startRoomChallenge(creator : Address, challengeId : ChallengeId) : async Bool {
    switch (roomChallengeInfo.get(challengeId)) {
      case (?chal) {
        // The display address is public; the caller must be the recorded table
        // creator (or the room creator / admin) to start a money table.
        ignore creator;
        let tableCreator = roomSeatPrincipal(challengeId, "__table_creator__");
        let callerIsTableCreator = switch (tableCreator) {
          case (?p) { Principal.equal(p, caller) };
          case null { Principal.toText(caller) == chal.creator };
        };
        let callerIsRoomCreator = switch (roomCreatorGet(chal.roomId)) {
          case (?p) { Principal.equal(p, caller) };
          case null { false };
        };
        if (not callerIsTableCreator and not callerIsRoomCreator and not isAdminCaller(caller)) {
          return false;
        };
        // Full table only — free-for-all, not a bracket
        if (chal.participantCount < chal.maxPlayers) { return false };
        if (chal.participantCount < 2) { return false };
        if (chal.status != 1) { return false };
        
        let now = Nat64.fromNat(Int.abs(Time.now()));
        let updatedChal = {
          chal with
          status = 2;
          startedAt = now;
        };
        
        roomChallengeInfo.put(challengeId, updatedChal);
        true
      };
      case null false;
    }
  };

  public shared({ caller }) func recordRoomChallengeWinner(
    reporter : Address,
    challengeId : ChallengeId,
    winner : Address
  ) : async Bool {
    switch (roomChallengeInfo.get(challengeId)) {
      case (?chal) {
        // Bind the report to the actual caller, not the public display address.
        // The reporter parameter is kept for compatibility with existing clients.
        ignore reporter;
        let tableCreator = roomSeatPrincipal(challengeId, "__table_creator__");
        let callerIsTableCreator = switch (tableCreator) {
          case (?p) { Principal.equal(p, caller) };
          case null { Principal.toText(caller) == chal.creator };
        };
        let callerIsRoomCreator = switch (roomCreatorGet(chal.roomId)) {
          case (?p) { Principal.equal(p, caller) };
          case null { false };
        };
        if (not callerIsTableCreator and not callerIsRoomCreator and not isAdminCaller(caller)) {
          return false;
        };
        
        if (chal.status != 2) { return false };
        
        var isParticipant = false;
        for (p in chal.participants.vals()) {
          if (p == winner) { isParticipant := true };
        };
        if (not isParticipant) { return false };
        
        // Use the same split as the native room transfer: fixed 5% host,
        // tournament platform rate, 1% vault, no caller-assigned moderator cut.
        // Previously this bookkeeping used 5/2/1 WICP, which disagreed with the
        // ICP actually paid out.
        let bps = splitBps(true, false, tournamentPlatformFeeBps);
        let platformFee = chal.prizePool * bps.platform / 10000;
        let roomHostFee = chal.prizePool * bps.host / 10000;
        let treasuryFee = chal.prizePool * bps.vault / 10000;
        let winnerPayout = chal.prizePool - platformFee - roomHostFee - treasuryFee;
        
        let txId = "payout-" # Nat.toText(Int.abs(Time.now()));
        let now = Nat64.fromNat(Int.abs(Time.now()));
        
        // Record treasury entries for transparency
        ignore recordTreasuryTransaction(
          #PlatformFee,
          "WICP",
          platformFee,
          ?"challenge_escrow",
          ?"platform",
          ?challengeId,
          null,
          "Platform fee"
        );
        
        ignore recordTreasuryTransaction(
          #PlatformFee,
          "WICP",
          roomHostFee,
          ?"challenge_escrow",
          ?chal.roomCreator,
          ?challengeId,
          null,
          "Room host fee"
        );
        
        ignore recordTreasuryTransaction(
          #TreasuryAllocation,
          "WICP",
          treasuryFee,
          ?"challenge_escrow",
          ?"treasury",
          ?challengeId,
          null,
          "Treasury fee"
        );
        
        ignore recordTreasuryTransaction(
          #PrizeDistribution,
          "WICP",
          winnerPayout,
          ?"challenge_escrow",
          ?winner,
          ?challengeId,
          null,
          "Winner payout"
        );
        
        let updatedChal = {
          chal with
          status = 3;
          winner = winner;
          completedAt = now;
          payoutTxId = txId;
          payoutAmount = winnerPayout;
          platformFeeAmount = platformFee;
          roomHostFeeAmount = roomHostFee;
          treasuryAmount = treasuryFee;
          payoutTimestamp = now;
        };
        
        roomChallengeInfo.put(challengeId, updatedChal);
        
        // Update player statistics for all participants
        let entryFeePerPlayer = chal.entryFee;
        for (player in chal.participants.vals()) {
          let statsKey = chal.roomId # ":" # player;
          let isWinner = (player == winner);
          let playerEarnings = if (isWinner) { winnerPayout } else { 0 };
          // Net can be negative for losers — clamp to 0 instead of trapping on Nat underflow.
          let netEarnings = if (playerEarnings >= entryFeePerPlayer) { playerEarnings - entryFeePerPlayer } else { 0 };
          
          let existingStats = switch (roomPlayerStats.get(statsKey)) {
            case (?stats) stats;
            case null {
              {
                roomId = chal.roomId;
                player = player;
                gamesPlayed = 0;
                wins = 0;
                losses = 0;
                totalEarnings = 0;
                totalEntryFees = 0;
                totalPayouts = 0;
                createdAt = now;
                lastPlayed = 0;
              };
            };
          };
          
          let updatedStats = {
            roomId = chal.roomId;
            player = player;
            gamesPlayed = existingStats.gamesPlayed + 1;
            wins = if (isWinner) { existingStats.wins + 1 } else { existingStats.wins };
            losses = if (isWinner) { existingStats.losses } else { existingStats.losses + 1 };
            totalEarnings = existingStats.totalEarnings + netEarnings;
            totalEntryFees = existingStats.totalEntryFees + entryFeePerPlayer;
            totalPayouts = existingStats.totalPayouts + playerEarnings;
            createdAt = existingStats.createdAt;
            lastPlayed = now;
          };
          
          roomPlayerStats.put(statsKey, updatedStats);
          
          // Update player's room list
          let playerRooms = switch (playerRoomStats.get(player)) {
            case (?rms) rms;
            case null [];
          };
          
          var alreadyInList = false;
          for (rm in playerRooms.vals()) {
            if (rm == chal.roomId) { alreadyInList := true };
          };
          
          if (not alreadyInList) {
            playerRoomStats.put(player, Array.append<RoomId>(playerRooms, [chal.roomId]));
          };
        };
        
        // Update global leaderboard
        let now2 = now;
        for (player in chal.participants.vals()) {
          let playerRooms = switch (playerRoomStats.get(player)) {
            case (?rms) rms;
            case null [];
          };
          
          // Calculate totals across all rooms
          var totalGames : Nat = 0;
          var totalWins : Nat = 0;
          var totalLosses : Nat = 0;
          var totalEarnings : Nat = 0;
          
          for (rm in playerRooms.vals()) {
            let key = rm # ":" # player;
            switch (roomPlayerStats.get(key)) {
              case (?stats) {
                totalGames += stats.gamesPlayed;
                totalWins += stats.wins;
                totalLosses += stats.losses;
                totalEarnings += stats.totalEarnings;
              };
              case null {};
            };
          };
          
          let winRate = if (totalGames > 0) { totalWins * 100 / totalGames } else { 0 };
          
          let leaderboardEntry : RoomLeaderboardEntry = {
            player = player;
            totalRooms = playerRooms.size();
            totalGamesPlayed = totalGames;
            totalWins = totalWins;
            totalLosses = totalLosses;
            totalEarnings = totalEarnings;
            winRate = winRate;
            lastActive = now2;
          };
          
          roomLeaderboard.put(player, leaderboardEntry);
        };
        
        true
      };
      case null false;
    }
  };

  public func recreateRoomChallenge(creator : Address, challengeId : ChallengeId) : async { #Ok : ChallengeId; #Err : Text } {
    switch (roomChallengeInfo.get(challengeId)) {
      case (?chal) {
        var canRecreate = (chal.creator == creator);
        
        if (not canRecreate) {
          switch (rooms.get(chal.roomId)) {
            case (?room) {
              for (member in room.members.vals()) {
                if (member == creator) { canRecreate := true };
              };
            };
            case null {};
          };
        };
        
        if (not canRecreate) { return #Err("Error: Not authorized") };
        if (chal.status != 3) { return #Err("Error: Challenge not completed") };
        
        let result = await createRoomChallenge(
          creator,
          chal.roomId,
          chal.gameType,
          chal.console,
          chal.maxPlayers,
          chal.entryFee,
          chal.rules
        );
        
        // Check if result is an error message or a valid ChallengeId
        if (Text.startsWith(result, #text("Error:"))) {
          #Err(result)
        } else {
          #Ok(result)
        }
      };
      case null { return #Err("Error: Challenge not found") };
    }
  };

  // Team functionality implementation
  func teamSplitsTotal(splits : [TeamMemberSplit]) : Nat {
    var s : Nat = 0;
    for (x in splits.vals()) { s += x.winSplitBps };
    s
  };

  func getTeamSplits(teamId : TeamId) : [TeamMemberSplit] {
    switch (teamWinSplits.get(teamId)) {
      case (?xs) xs;
      case null [];
    }
  };

  public shared({ caller }) func createTeam(creator : Address, name : Text, avatar : Text, description : Text, gameSpecialties : [Text]) : async ?TeamId {
    // Check if player is already in a team
    switch (playerTeams.get(creator)) {
      case (?_) { return null }; // Already in a team
      case null {};
    };
    
    let teamId : TeamId = "team-" # Nat.toText(Int.abs(Time.now()));
    let now = Nat64.fromNat(Int.abs(Time.now()));
    
    let teamInfo : TeamInfo = {
      id = teamId;
      name = name;
      captain = creator;
      members = [creator];
      createdAt = now;
      avatar = avatar;
      description = description;
      gameSpecialties = gameSpecialties;
      tournamentWins = 0;
      tournamentLosses = 0;
      totalEarnings = 0;
      isActive = true;
    };
    
    teams.put(teamId, teamInfo);
    teamMembers.put(teamId, [creator]);
    // Captain starts with 100% of team prize until invites reallocate splits
    teamWinSplits.put(teamId, [{ member = creator; winSplitBps = 10000 }]);
    playerTeams.put(creator, teamId);
    teamTournaments.put(teamId, []);
    // Record captain principal (team prize payout payee)
    teamMemberPut(teamId, creator, caller);
    
    ?teamId
  };

  public func inviteToTeam(teamId : TeamId, inviter : Address, invitee : Address) : async Bool {
    await inviteToTeamEx(teamId, inviter, invitee, 0)
  };

  /// Invite with win-split % in basis points (e.g. 2500 = 25% of team prize).
  /// On accept, captain's share is reduced by this amount (must leave captain ≥ 0).
  public func inviteToTeamEx(teamId : TeamId, inviter : Address, invitee : Address, winSplitBps : Nat) : async Bool {
    // Verify inviter is team captain
    switch (teams.get(teamId)) {
      case null { return false };
      case (?team) {
        if (team.captain != inviter) { return false }; // Only captain can invite
        if (not team.isActive) { return false }; // Team must be active
      };
    };

    if (winSplitBps > 10000) { return false };
    
    // Check if invitee is already in a team
    switch (playerTeams.get(invitee)) {
      case (?_) { return false }; // Already in a team
      case null {};
    };

    // Captain must have enough unallocated share to offer
    let splits = getTeamSplits(teamId);
    var captainBps : Nat = 0;
    for (s in splits.vals()) {
      if (s.member == inviter) { captainBps := s.winSplitBps };
    };
    if (winSplitBps > 0 and winSplitBps > captainBps) { return false };
    
    let now = Nat64.fromNat(Int.abs(Time.now()));
    let invitation : TeamInvitation = {
      teamId = teamId;
      inviter = inviter;
      invitee = invitee;
      status = #Pending;
      createdAt = now;
      expiresAt = now + 86400 * 7; // 7 days expiration
      winSplitBps = winSplitBps;
    };
    
    // Add invitation to invitee's list
    switch (teamInvitations.get(invitee)) {
      case null { teamInvitations.put(invitee, [invitation]) };
      case (?invitations) { teamInvitations.put(invitee, Array.append(invitations, [invitation])) }
    };
    
    true
  };

  public shared({ caller }) func respondToTeamInvitation(invitee : Address, teamId : TeamId, accept : Bool) : async Bool {
    switch (teamInvitations.get(invitee)) {
      case null { return false };
      case (?invitations) {
        var found = false;
        var updatedInvitations : [TeamInvitation] = [];
        // Guards against double-processing duplicate pending invites in one call.
        var alreadySeated = switch (playerTeams.get(invitee)) { case (?t) { t == teamId }; case null { false } };
        
        for (invitation in invitations.vals()) {
          if (invitation.teamId == teamId and invitation.invitee == invitee and invitation.status == #Pending) {
            found := true;
            let now = Nat64.fromNat(Int.abs(Time.now()));
            
            if (now > invitation.expiresAt) {
              // Invitation expired
              updatedInvitations := Array.append(updatedInvitations, [{ invitation with status = #Expired }]);
            } else if (accept and alreadySeated) {
              // Duplicate accept of the same team — reject the extra pending invite
              updatedInvitations := Array.append(updatedInvitations, [{ invitation with status = #Rejected }]);
            } else if (accept) {
              // Accept invitation
              updatedInvitations := Array.append(updatedInvitations, [{ invitation with status = #Accepted }]);
              
              // Add player to team + allocate win split from captain
              switch (teams.get(teamId)) {
                case (?team) {
                  let updatedMembers = Array.append(team.members, [invitee]);
                  teams.put(teamId, { team with members = updatedMembers });
                  teamMembers.put(teamId, updatedMembers);
                  playerTeams.put(invitee, teamId);

                  let bps = invitation.winSplitBps;
                  var newSplits : [TeamMemberSplit] = [];
                  let existing = getTeamSplits(teamId);
                  if (Array.size(existing) == 0) {
                    // Fallback: captain remainder + invitee
                    let cap = if (bps >= 10000) { 0 } else { 10000 - bps };
                    newSplits := [
                      { member = team.captain; winSplitBps = cap },
                      { member = invitee; winSplitBps = bps },
                    ];
                  } else {
                    for (s in existing.vals()) {
                      if (s.member == team.captain) {
                        let nextCap = if (s.winSplitBps >= bps) { s.winSplitBps - bps } else { 0 };
                        newSplits := Array.append(newSplits, [{ member = s.member; winSplitBps = nextCap }]);
                      } else {
                        newSplits := Array.append(newSplits, [s]);
                      };
                    };
                    if (bps > 0) {
                      newSplits := Array.append(newSplits, [{ member = invitee; winSplitBps = bps }]);
                    } else {
                      newSplits := Array.append(newSplits, [{ member = invitee; winSplitBps = 0 }]);
                    };
                  };
                  teamWinSplits.put(teamId, newSplits);
                  // Record accepted member principal (team prize payout payee) + seat flag
                  teamMemberPut(teamId, invitee, caller);
                  alreadySeated := true;
                };
                case null {};
              };
            } else {
              // Reject invitation
              updatedInvitations := Array.append(updatedInvitations, [{ invitation with status = #Rejected }]);
            };
          } else {
            updatedInvitations := Array.append(updatedInvitations, [invitation]);
          };
        };
        
        if (found) {
          teamInvitations.put(invitee, updatedInvitations);
          true
        } else {
          false
        }
      }
    }
  };

  /// Captain sets/adjusts member win-split bps. Total must remain ≤ 10000; remainder stays on captain.
  public func setTeamWinSplits(teamId : TeamId, captain : Address, splits : [(Address, Nat)]) : async Bool {
    switch (teams.get(teamId)) {
      case null { false };
      case (?team) {
        if (team.captain != captain) { return false };
        var total : Nat = 0;
        var out : [TeamMemberSplit] = [];
        for ((m, bps) in splits.vals()) {
          // member must be on roster
          var onRoster = false;
          for (x in team.members.vals()) {
            if (x == m) { onRoster := true };
          };
          if (not onRoster) { return false };
          if (bps > 10000) { return false };
          total += bps;
          out := Array.append(out, [{ member = m; winSplitBps = bps }]);
        };
        if (total != 10000) { return false };
        teamWinSplits.put(teamId, out);
        true
      };
    }
  };

  public query func getTeamWinSplits(teamId : TeamId) : async [TeamMemberSplit] {
    getTeamSplits(teamId)
  };

  public func removeFromTeam(teamId : TeamId, captain : Address, member : Address) : async Bool {
    switch (teams.get(teamId)) {
      case null { return false };
      case (?team) {
        if (team.captain != captain) { return false }; // Only captain can remove
        if (member == captain) { return false }; // Cannot remove captain
        
        // Remove member from team
        var updatedMembers : [Address] = [];
        for (m in team.members.vals()) {
          if (m != member) {
            updatedMembers := Array.append(updatedMembers, [m]);
          };
        };

        // Reclaim removed member's split onto captain
        var reclaimed : Nat = 0;
        var captainBps : Nat = 0;
        var others : [TeamMemberSplit] = [];
        for (s in getTeamSplits(teamId).vals()) {
          if (s.member == member) {
            reclaimed += s.winSplitBps;
          } else if (s.member == captain) {
            captainBps := s.winSplitBps;
          } else {
            others := Array.append(others, [s]);
          };
        };
        let captainLine : TeamMemberSplit = {
          member = captain;
          winSplitBps = captainBps + reclaimed;
        };
        teamWinSplits.put(teamId, Array.append([captainLine], others));
        
        teams.put(teamId, { team with members = updatedMembers });
        teamMembers.put(teamId, updatedMembers);
        ignore playerTeams.remove(member);
        
        true
      }
    }
  };

  public func disbandTeam(teamId : TeamId, captain : Address) : async Bool {
    switch (teams.get(teamId)) {
      case null { return false };
      case (?team) {
        if (team.captain != captain) { return false }; // Only captain can disband
        
        // Remove all members from team tracking
        for (member in team.members.vals()) {
          ignore playerTeams.remove(member);
        };
        
        // Mark team as inactive
        teams.put(teamId, { team with isActive = false });
        
        true
      }
    }
  };

  public func updateTeamStats(teamId : TeamId, isWin : Bool, earnings : Nat) : async () {
    switch (teams.get(teamId)) {
      case (?team) {
        let updatedWins = if (isWin) { team.tournamentWins + 1 } else { team.tournamentWins };
        let updatedLosses = if (not isWin) { team.tournamentLosses + 1 } else { team.tournamentLosses };
        let updatedEarnings = team.totalEarnings + earnings;
        
        teams.put(teamId, { 
          team with 
          tournamentWins = updatedWins;
          tournamentLosses = updatedLosses;
          totalEarnings = updatedEarnings;
        });
      };
      case null {};
    }
  };

  // Team query functions
  public query func getTeamInfo(teamId : TeamId) : async ?TeamInfo { teams.get(teamId) };
  public query func getTeamMembers(teamId : TeamId) : async [Address] { switch (teamMembers.get(teamId)) { case (?members) members; case null [] } };
  public query func getPlayerTeam(player : Address) : async ?TeamId { playerTeams.get(player) };
  public query func getTeamInvitations(player : Address) : async [TeamInvitation] { switch (teamInvitations.get(player)) { case (?invitations) invitations; case null [] } };
  public query func getTeamTournaments(teamId : TeamId) : async [TournamentId] { switch (teamTournaments.get(teamId)) { case (?tournaments) tournaments; case null [] } };
  public query func listTeams() : async [(TeamId, TeamInfo)] { Iter.toArray(teams.entries()) };

  public shared({ caller }) func disputeChallenge(id : ChallengeId, _reason : Text) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        let monitorOk = c.monitor != "" and Principal.toText(caller) == c.monitor;
        if (not isChallengeParticipantCaller(c, id, caller) and not monitorOk and not isAdminCaller(caller)) {
          return false;
        };
        challenges.put(id, { c with status = 5 });
        true
      }
    }
  };

  /// Creator cancels an open (unaccepted) challenge — refunds escrow if any.
  /// Creator (or admin) cancels an open, unaccepted challenge (1 seat). Record kept at
  /// status 0 so the escrow can be refunded via refundCancelledChallenge.
  public shared({ caller }) func cancelChallenge(id : ChallengeId, _reason : Text) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        // Only the creator cancels their own open (1 seat) challenge
        let creatorOk = switch (challengeCreatorGet(id)) {
          case (?cp) { Principal.equal(cp, caller) };
          case null { Principal.toText(caller) == c.creator };
        };
        if (not creatorOk and not isAdminCaller(caller)) { return false };
        // Only open challenges that have not been accepted (1 seat)
        if (c.status != 1) { return false };
        if (c.currentParticipants >= 2) { return false };
        challenges.put(id, {
          c with
          status = 0;
          contractBalance = 0;
          totalPrizePool = 0;
          cancelRequester = ("" : Address);
          cancelRequestedAt = (0 : Nat64);
        });
        true
      }
    }
  };

  /// Step 1: player requests mutual cancel (standalone only — tournament == "")
  /// Requires both seats filled (status 2/3) — not open/invite.
  public shared({ caller }) func requestMutualCancel(id : ChallengeId, who : Address, _serviceFee : Nat) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (c.tournament != "") { return false };
        if (c.status != 2 and c.status != 3) { return false };
        if (c.currentParticipants < 2) { return false };
        // Caller must be a participant requesting for their own seat
        if (not isSeatCaller(c, id, who, caller) and not isAdminCaller(caller)) { return false };
        if (c.cancelRequester != "") { return false };
        let now = Nat64.fromNat(Int.abs(Time.now()));
        challenges.put(id, {
          c with
          cancelRequester = who;
          cancelRequestedAt = now;
        });
        true
      }
    }
  };

  public shared({ caller }) func withdrawMutualCancel(id : ChallengeId, who : Address) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (c.cancelRequester != who) { return false };
        if (not isSeatCaller(c, id, who, caller) and not isAdminCaller(caller)) { return false };
        challenges.put(id, {
          c with
          cancelRequester = ("" : Address);
          cancelRequestedAt = (0 : Nat64);
        });
        true
      }
    }
  };

  /// Step 2: other player accepts → status 6 cancelled (refund via refundCancelledChallenge)
  public shared({ caller }) func acceptMutualCancel(id : ChallengeId, who : Address) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (c.cancelRequester == "") { return false };
        if (who == c.cancelRequester) { return false };
        // Caller must be the other participant accepting for their own seat
        if (not isSeatCaller(c, id, who, caller) and not isAdminCaller(caller)) { return false };
        if (c.tournament != "") { return false };
        challenges.put(id, {
          c with
          status = 6;
          cancelRequester = ("" : Address);
          cancelRequestedAt = (0 : Nat64);
        });
        true
      }
    }
  };

  /// Non-requester disputes cancel when either score > 0 — video proof required
  public shared({ caller }) func disputeMutualCancel(id : ChallengeId, who : Address, videoProof : Text, reason : Text) : async Bool {
    switch (challenges.get(id)) {
      case null { false };
      case (?c) {
        if (c.cancelRequester == "") { return false };
        if (who == c.cancelRequester) { return false };
        if (not isSeatCaller(c, id, who, caller) and not isAdminCaller(caller)) { return false };
        if (c.player1score == 0 and c.player2score == 0) { return false };
        if (videoProof == "") { return false };
        challenges.put(id, {
          c with
          status = 5;
          disputeBy = who;
          disputeVideo = videoProof;
          disputeReason = reason;
          cancelRequester = ("" : Address);
          cancelRequestedAt = (0 : Nat64);
        });
        true
      }
    }
  };

  // Dispute resolution system
  public func createDispute(challengeId : ChallengeId, disputedBy : Address, reason : Text) : async ?Dispute {
    // Check if challenge exists and is in appropriate state
    switch (challenges.get(challengeId)) {
      case null { return null };
      case (?challenge) {
        if (challenge.status != 3 and challenge.status != 4) { return null }; // Must be scored or confirmed
        
        // Check if dispute already exists
        switch (disputes.get(challengeId)) {
          case (?_) { return null }; // Dispute already exists
          case null {};
        };
        
        let now = Nat64.fromNat(Int.abs(Time.now()));
        let expiresAt = now + 86400 * 3; // 3 days to resolve
        
        let dispute : Dispute = {
          challengeId = challengeId;
          disputedBy = disputedBy;
          disputedAt = now;
          status = #Active;
          votes = [];
          expiresAt = expiresAt;
        };
        
        disputes.put(challengeId, dispute);
        ?dispute
      }
    }
  };

  public func voteOnDispute(challengeId : ChallengeId, moderator : Address, winner : Address, weight : Nat) : async Bool {
    // Check if moderator exists and has appropriate role
    switch (moderators.get(moderator)) {
      case (?mod) {
        switch (mod.role) {
          case (#BaseReferee) {};
          case (#VettedMod) {};
          case (#SuperMod) {};
          case (#AdminMod) {};
        }
      };
      case null return false;
    };
    
    // Check if dispute exists and is active
    switch (disputes.get(challengeId)) {
      case (?dispute) {
        if (dispute.status != #Active) { return false };
        
        let now = Nat64.fromNat(Int.abs(Time.now()));
        if (now > dispute.expiresAt) { return false }; // Dispute expired
        
        // Check if moderator already voted
        for (vote in dispute.votes.vals()) {
          if (vote.moderator == moderator) { return false }; // Already voted
        };
        
        // Add vote
        let newVote : Vote = {
          moderator = moderator;
          winner = winner;
          weight = weight;
        };
        
        let updatedVotes = Array.append<Vote>(dispute.votes, [newVote]);
        let updatedDispute = { dispute with votes = updatedVotes };
        disputes.put(challengeId, updatedDispute);
        
        // Update moderator stats
        switch (moderators.get(moderator)) {
          case (?mod) {
            let updatedMod = { mod with disputesResolved = mod.disputesResolved + 1 };
            moderators.put(moderator, updatedMod);
          };
          case null {};
        };
        
        true
      };
      case null false;
    }
  };

  public func finalizeDispute(challengeId : ChallengeId, finalizer : Address) : async Bool {
    // Check if finalizer is SuperMod or AdminMod
    switch (moderators.get(finalizer)) {
      case (?mod) {
        switch (mod.role) {
          case (#SuperMod) {};
          case (#AdminMod) {};
          case _ return false;
        }
      };
      case null return false;
    };
    
    switch (disputes.get(challengeId)) {
      case (?dispute) {
        if (dispute.status != #Active) { return false };
        
        // Count votes
        var voteCount = HashMap.HashMap<Address, Nat>(16, Text.equal, Text.hash);
        for (vote in dispute.votes.vals()) {
          let current = switch (voteCount.get(vote.winner)) { case (?c) c; case null 0 };
          voteCount.put(vote.winner, current + vote.weight);
        };
        
        // Find winner (address with most votes)
        var winningAddress = "";
        var maxVotes = 0;
        for ((addr, votes) in voteCount.entries()) {
          if (votes > maxVotes) {
            winningAddress := addr;
            maxVotes := votes;
          };
        };
        
        if (winningAddress == "") { return false }; // No votes
        
        // Apply penalty to the loser (disputedBy if they lost, otherwise the other player)
        let loser = if (winningAddress == dispute.disputedBy) {
          // disputedBy won, so the other player (opponent) loses
          switch (challenges.get(challengeId)) {
            case (?challenge) {
              if (challenge.creator == dispute.disputedBy) { challenge.opponent } else { challenge.creator }
            };
            case null return false;
          }
        } else {
          // disputedBy lost
          dispute.disputedBy
        };
        
        // Apply 90-day penalty to loser only
        let now = Nat64.fromNat(Int.abs(Time.now()));
        let penaltyUntil = now + (90 * 24 * 3600); // 90 days in seconds
        
        // Update penalty for loser
        switch (penalties.get(loser)) {
          case (?currentPenalty) {
            let newMultiplier = currentPenalty.multiplier * 2; // Double the penalty
            penalties.put(loser, { surchargeUntil = penaltyUntil; multiplier = newMultiplier });
          };
          case null {
            penalties.put(loser, { surchargeUntil = penaltyUntil; multiplier = 2 });
          };
        };
        
        // Update gamer profile with penalty
        switch (gamers.get(loser)) {
          case (?gamer) {
            let updatedGamer = { gamer with penaltyMultiplier = 2 }; // Set penalty multiplier
            gamers.put(loser, updatedGamer);
          };
          case null {
            // Create gamer with penalty if doesn't exist
            let penalizedGamer : Gamer = {
              wallet = loser;
              username = "Anonymous";
              avatarUrl = "";
              baseRake = 800; // 8% default
              totalGamesPlayed = 0;
              totalTournamentsHosted = 0;
              disputeWinRate = 0;
              upvotes = 0;
              penaltyMultiplier = 2; // Penalty multiplier
              wins = 0;
              losses = 0;
              currentWinStreak = 0;
              currentLossStreak = 0;
              longestWinStreak = 0;
              longestLossStreak = 0;
              gameRecords = [];
              // Earnings tracking
              totalHeadsUpEarnings = 0;
              totalHeadsUpLosses = 0;
              totalTournamentEarnings = 0;
              totalTournamentLosses = 0;
              tournamentWins = 0;
              tournamentLosses = 0;
              earningsByToken = [];
            };
            gamers.put(loser, penalizedGamer);
          };
        };
        
        // Mirror the dispute ruling into the challenge so the majority winner can claim
        // via distributeChallengePrizeNativeICP (status 4 + scoreIsFinal + seat principal).
        if (not isPayoutDone("chal:" # challengeId)) {
          switch (challenges.get(challengeId)) {
            case (?ch) {
              if (ch.status == 4 or ch.status == 5) {
                if (winningAddress == ch.creator) {
                  challenges.put(challengeId, {
                    ch with player1score = 1; player2score = 0; status = 4; scoreIsFinal = true;
                  });
                } else if (winningAddress == ch.opponent) {
                  challenges.put(challengeId, {
                    ch with player1score = 0; player2score = 1; status = 4; scoreIsFinal = true;
                  });
                };
              };
            };
            case null {};
          };
        };

        // Mark dispute as resolved
        let updatedDispute = { dispute with status = #Resolved };
        disputes.put(challengeId, updatedDispute);
        
        true
      };
      case null false;
    }
  };

  public query func getDispute(challengeId : ChallengeId) : async ?Dispute { disputes.get(challengeId) };
  public query func listActiveDisputes() : async [Dispute] {
    var activeDisputes : [Dispute] = [];
    for (dispute in disputes.vals()) {
      if (dispute.status == #Active) {
        activeDisputes := Array.append<Dispute>(activeDisputes, [dispute]);
      }
    };
    activeDisputes
  };

  // Web4 HTTP Request Handler (update)
  public func http_request_update(request : {
    method : Text;
    url : Text;
    headers : [(Text, Text)];
    body : [Nat8];
  }) : async {
    status_code : Nat16;
    headers : [(Text, Text)];
    body : [Nat8];
  } {
    // Parse URL path
    let path = request.url;
    
    // Health Check is implemented below with detailed metrics
    
    // Games Registry Endpoint
    if (request.method == "GET" and path == "/games") {
      var gamesList : [(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })] = [];
      for ((gameId, metadata) in gameMetadata.entries()) {
        gamesList := Array.append<(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })>(gamesList, [(gameId, metadata)]);
      };
      let jsonResponse = gameListToJson(gamesList);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Rules Registry Endpoint
    if (request.method == "GET" and Text.contains(path, #text "/rules/")) {
      let gameId = getGameIdFromPath(path);
      let rules = switch (rulesByGame.get(gameId)) {
        case (?xs) xs;
        case null [];
      };
      let jsonResponse = rulesListToJson(rules);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Supported Tokens Endpoint
    if (request.method == "GET" and path == "/tokens") {
      var tokensList : [(Text, TokenInfo)] = [];
      for ((tokenId, info) in supportedTokens.entries()) {
        tokensList := Array.append<(Text, TokenInfo)>(tokensList, [(tokenId, info)]);
      };
      let jsonResponse = tokensListToJson(tokensList);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Treasury Transactions Endpoint
    if (request.method == "GET" and Text.contains(path, #text "/treasury/transactions")) {
      // Parse query parameters for filtering
      let tokenType = getQueryParam(request.url, "token");
      let txType = getQueryParam(request.url, "type");
      let limit = getQueryParamNat(request.url, "limit", 50);
      let offset = getQueryParamNat(request.url, "offset", 0);
      
      // Convert transaction type string to variant
      let transactionType = switch (txType) {
        case (?"deposit") ?#Deposit;
        case (?"withdrawal") ?#Withdrawal;
        case (?"rake") ?#RakeCollection;
        case (?"prize") ?#PrizeDistribution;
        case (?"fee") ?#PlatformFee;
        case (?"allocation") ?#TreasuryAllocation;
        case _ null;
      };
      
      // Get filtered transactions directly
      var result : [TreasuryTransaction] = [];
      let start = offset;
      let max = limit;
      var count = 0;
      var added = 0;
      
      for (tx in treasuryTransactionList.vals()) {
        if (count >= start and added < max) {
          let matchesToken = switch (tokenType) {
            case (?t) tx.tokenType == t;
            case null true;
          };
          let matchesType = switch (transactionType) {
            case (?tt) tx.transactionType == tt;
            case null true;
          };
          
          if (matchesToken and matchesType) {
            result := Array.append<TreasuryTransaction>(result, [tx]);
            added := added + 1;
          };
        };
        count := count + 1;
      };
      let jsonResponse = treasuryTransactionsToJson(result);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Treasury Balance Summary Endpoint
    if (request.method == "GET" and path == "/treasury/balances") {
      var summary : [(Text, Nat)] = [];
      // WICP is now the primary token
      let tokens = ["WICP", "ICP", "ckBTC", "ckETH", "XTC"];
      
      for (token in tokens.vals()) {
        var balance = 0;
        for (tx in treasuryTransactionList.vals()) {
          if (tx.tokenType == token) {
            switch (tx.transactionType) {
              case (#Deposit) balance := balance + tx.amount;
              case (#RakeCollection) balance := balance + tx.amount;
              case (#Withdrawal) balance := balance - tx.amount;
              case (#PrizeDistribution) balance := balance - tx.amount;
              case (#PlatformFee) balance := balance + tx.amount;
              case (#TreasuryAllocation) balance := balance + tx.amount;
            }
          }
        };
        if (balance > 0) {
          summary := Array.append<(Text, Nat)>(summary, [(token, balance)]);
        }
      };
      
      let jsonResponse = treasurySummaryToJson(summary);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Treasury Balance by Token Endpoint
    if (request.method == "GET" and Text.contains(path, #text "/treasury/balance/")) {
      let tokenId = getTokenIdFromPath(path);
      var balance = 0;
      for (tx in treasuryTransactionList.vals()) {
        if (tx.tokenType == tokenId) {
          switch (tx.transactionType) {
            case (#Deposit) balance := balance + tx.amount;
            case (#RakeCollection) balance := balance + tx.amount;
            case (#Withdrawal) balance := balance - tx.amount;
            case (#PrizeDistribution) balance := balance - tx.amount;
            case (#PlatformFee) balance := balance + tx.amount;
            case (#TreasuryAllocation) balance := balance + tx.amount;
          }
        }
      };
      
      let jsonResponse = "{\"token\":\"" # tokenId # "\",\"balance\":" # Nat.toText(balance) # "}";
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Treasury Donation Endpoint
    if (request.method == "POST" and path == "/treasury/donate") {
      // Parse JSON body for donation details
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          // Simple JSON parsing for donation parameters
          let tokenType = extractJson(text, "tokenType");
          let amountText = extractJson(text, "amount");
          let donor = extractJson(text, "donor");
          let description = extractJson(text, "description");
          let desc = switch (description) { case (?d) d; case null "" };
          
          switch (tokenType, amountText, donor) {
            case (?token, ?amountStr, ?donorAddr) {
              let amount = Nat.fromText(amountStr);
              switch (amount) {
                case (?amt) {
                  let success = await donate(token, amt, donorAddr, desc);
                  if (success) {
                    return {
                      status_code = 200;
                      headers = [("Content-Type", "application/json")];
                      body = Blob.toArray(Text.encodeUtf8("{\"status\":\"success\",\"message\":\"Donation recorded\"}"));
                    }
                  } else {
                    return {
                      status_code = 400;
                      headers = [("Content-Type", "application/json")];
                      body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Invalid donation parameters\"}"));
                    }
                  }
                };
                case null {
                  return {
                    status_code = 400;
                    headers = [("Content-Type", "application/json")];
                    body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Invalid amount\"}"));
                  }
                };
              }
            };
            case _ {
              return {
                status_code = 400;
                headers = [("Content-Type", "application/json")];
                body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Missing required parameters\"}"));
              }
            };
          }
        };
        case null {
          return {
            status_code = 400;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Invalid request body\"}"));
          }
        };
      }
    };
    
    // Treasury Allocation Limits Endpoint
    if (request.method == "GET" and path == "/treasury/allocation-limits") {
      // WICP is now the primary token for allocations
      let tokens = ["WICP", "ICP", "ckBTC", "ckETH", "XTC"];
      var limits : [{ token : Text; limit : Nat; current : Nat }] = [];
      
      for (token in tokens.vals()) {
        let limit = await getFreeTournamentAllocationLimit(token);
        let current = await getCurrentFreeTournamentAllocation(token);
        limits := Array.append<{ token : Text; limit : Nat; current : Nat }>(limits, [{ token = token; limit = limit; current = current }]);
      };
      
      let jsonResponse = allocationLimitsToJson(limits);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Tournament Bracket Endpoints (Temporarily disabled - need to be called directly)
    // if (request.method == "GET" and Text.contains(path, #text "/tournament/bracket/")) {
    //   let tournamentId = getTournamentIdFromPath(path);
    //   let bracketDetails = getTournamentBracketDetails(tournamentId);
    //   
    //   switch (bracketDetails) {
    //     case (?details) {
    //       let jsonResponse = bracketDetailsToJson(details);
    //       return {
    //         status_code = 200;
    //         headers = [("Content-Type", "application/json")];
    //         body = Blob.toArray(Text.encodeUtf8(jsonResponse));
    //       }
    //     };
    //     case null {
    //       return {
    //         status_code = 404;
    //         headers = [("Content-Type", "application/json")];
    //         body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Tournament not found\"}"));
    //       }
    //     };
    //   }
    // };
    
    // Tournament Bracket State Endpoint (Temporarily disabled - need to be called directly)
    // if (request.method == "GET" and Text.contains(path, #text "/tournament/state/")) {
    //   let tournamentId = getTournamentIdFromPath(path);
    //   let bracketState = getTournamentBracketState(tournamentId);
    //   
    //   let jsonResponse = tournamentBracketStateToJson(bracketState);
    //   return {
    //     status_code = 200;
    //     headers = [("Content-Type", "application/json")];
    //     body = Blob.toArray(Text.encodeUtf8(jsonResponse));
    //   }
    // };

    // Enhanced Health Check with detailed metrics
    if (request.method == "GET" and path == "/health") {
      let healthStatus = await getHealthStatus();
      let systemMetrics = await getSystemMetrics();
      let performanceMetrics = await getPerformanceMetrics();
      
      var json = "{";
      let statusText = switch (healthStatus.status) {
        case (#Healthy) "healthy";
        case (#Degraded) "degraded";
        case (#Unhealthy) "unhealthy";
        case (#Critical) "critical";
      };
      json #= "\"status\": \"" # statusText # "\",";
      json #= "\"overallScore\": " # Nat.toText(healthStatus.overallScore) # ",";
      
      // System metrics
      json #= "\"systemMetrics\": {";
      json #= "\"totalChallenges\": " # Nat.toText(systemMetrics.totalChallenges) # ",";
      json #= "\"activeChallenges\": " # Nat.toText(systemMetrics.activeChallenges) # ",";
      json #= "\"completedChallenges\": " # Nat.toText(systemMetrics.completedChallenges) # ",";
      json #= "\"disputedChallenges\": " # Nat.toText(systemMetrics.disputedChallenges) # ",";
      json #= "\"totalTournaments\": " # Nat.toText(systemMetrics.totalTournaments) # ",";
      json #= "\"activeTournaments\": " # Nat.toText(systemMetrics.activeTournaments) # ",";
      json #= "\"completedTournaments\": " # Nat.toText(systemMetrics.completedTournaments) # ",";
      json #= "\"totalParticipants\": " # Nat.toText(systemMetrics.totalParticipants) # ",";
      json #= "\"totalPrizePool\": " # Nat.toText(systemMetrics.totalPrizePool) # ",";
      json #= "\"totalRakeCollected\": " # Nat.toText(systemMetrics.totalRakeCollected) # ",";
      json #= "\"systemUptime\": " # Nat64.toText(systemMetrics.systemUptime) # ",";
      json #= "\"lastHealthCheck\": " # Nat64.toText(systemMetrics.lastHealthCheck);
      json #= "},";
      
      // Performance metrics
      json #= "\"performanceMetrics\": {";
      json #= "\"averageChallengeCompletionTime\": " # Nat64.toText(performanceMetrics.averageChallengeCompletionTime) # ",";
      json #= "\"averageTournamentCompletionTime\": " # Nat64.toText(performanceMetrics.averageTournamentCompletionTime) # ",";
      json #= "\"challengeDisputeRate\": " # Float.toText(performanceMetrics.challengeDisputeRate) # ",";
      json #= "\"tournamentCompletionRate\": " # Float.toText(performanceMetrics.tournamentCompletionRate) # ",";
      json #= "\"activeUsers\": " # Nat.toText(performanceMetrics.activeUsers) # ",";
      json #= "\"dailyActiveUsers\": " # Nat.toText(performanceMetrics.dailyActiveUsers) # ",";
      json #= "\"weeklyActiveUsers\": " # Nat.toText(performanceMetrics.weeklyActiveUsers) # ",";
      json #= "\"monthlyActiveUsers\": " # Nat.toText(performanceMetrics.monthlyActiveUsers);
      json #= "},";
      
      // Components
      json #= "\"components\": [";
      var first = true;
      for (component in healthStatus.components.vals()) {
        if (not first) { json #= "," };
        json #= "{";
        json #= "\"name\": \"" # component.name # "\",";
        let componentStatusText = switch (component.status) {
          case (#Healthy) "healthy";
          case (#Degraded) "degraded";
          case (#Unhealthy) "unhealthy";
          case (#Critical) "critical";
        };
        json #= "\"status\": \"" # componentStatusText # "\",";
        json #= "\"message\": \"" # component.message # "\",";
        json #= "\"lastCheck\": " # Nat64.toText(component.lastCheck);
        json #= "}";
        first := false;
      };
      json #= "],";
      
      // Recommendations
      json #= "\"recommendations\": [";
      first := true;
      for (rec in healthStatus.recommendations.vals()) {
        if (not first) { json #= "," };
        json #= "\"" # rec # "\"";
        first := false;
      };
      json #= "]";
      
      json := json # "}";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };

    // WICP debit endpoints (approve + pull model)
    if (request.method == "POST" and Text.contains(path, #text "/challenge/wicp/debit")) {
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          let challengeId = extractJson(text, "challengeId");
          let fromText = extractJson(text, "from");
          let amountText = extractJson(text, "amount");
          switch (challengeId, fromText, amountText) {
            case (?cid, ?fromAddr, ?amtStr) {
              switch (Nat.fromText(amtStr)) {
                case (?amt) {
                  let ok = await debitChallengeWICP(cid, Principal.fromText(fromAddr), amt);
                  let body = if (ok) { "{\"ok\":true}" } else { "{\"ok\":false}" };
                  return { status_code = 200; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8(body)) };
                };
                case null {
                  return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid amount\"}")) };
                };
              };
            };
            case _ { return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"missing parameters\"}")) } };
          };
        };
        case null { return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid body\"}")) } };
      };
    };

    if (request.method == "POST" and Text.contains(path, #text "/challenge/wicp/debit-opponent")) {
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          let challengeId = extractJson(text, "challengeId");
          let fromText = extractJson(text, "from");
          let amountText = extractJson(text, "amount");
          switch (challengeId, fromText, amountText) {
            case (?cid, ?fromAddr, ?amtStr) {
              switch (Nat.fromText(amtStr)) {
                case (?amt) {
                  let ok = await debitChallengeOpponentWICP(cid, Principal.fromText(fromAddr), amt);
                  let body = if (ok) { "{\"ok\":true}" } else { "{\"ok\":false}" };
                  return { status_code = 200; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8(body)) };
                };
                case null {
                  return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid amount\"}")) };
                };
              };
            };
            case _ { return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"missing parameters\"}")) } };
          };
        };
        case null { return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid body\"}")) } };
      };
    };

    if (request.method == "POST" and Text.contains(path, #text "/tournament/wicp/debit")) {
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          let tournamentId = extractJson(text, "tournamentId");
          let fromText = extractJson(text, "from");
          let amountText = extractJson(text, "amount");
          switch (tournamentId, fromText, amountText) {
            case (?tid, ?fromAddr, ?amtStr) {
              switch (Nat.fromText(amtStr)) {
                case (?amt) {
                  let ok = await debitTournamentWICP(tid, Principal.fromText(fromAddr), amt);
                  let body = if (ok) { "{\"ok\":true}" } else { "{\"ok\":false}" };
                  return { status_code = 200; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8(body)) };
                };
                case null {
                  return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid amount\"}")) };
                };
              };
            };
            case _ { return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"missing parameters\"}")) } };
          };
        };
        case null { return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid body\"}")) } };
      };
    };

    if (request.method == "POST" and Text.contains(path, #text "/donate/wicp/debit")) {
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          let fromText = extractJson(text, "from");
          let amountText = extractJson(text, "amount");
          let memo = extractJson(text, "memo");
          switch (fromText, amountText) {
            case (?fromAddr, ?amtStr) {
              switch (Nat.fromText(amtStr)) {
                case (?amt) {
                  let ok = await debitDonationWICP(Principal.fromText(fromAddr), amt, switch (memo) { case (?m) m; case null "" });
                  let body = if (ok) { "{\"ok\":true}" } else { "{\"ok\":false}" };
                  return { status_code = 200; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8(body)) };
                };
                case null {
                  return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid amount\"}")) };
                };
              };
            };
            case _ { return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"missing parameters\"}")) } };
          };
        };
        case null { return { status_code = 400; headers = [("Content-Type","application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid body\"}")) } };
      };
    };
    // System Alerts Endpoint
    if (request.method == "GET" and path == "/alerts") {
      let resolved = getQueryParamText(request.url, "resolved", null);
      let resolvedFilter = switch (resolved) {
        case (?"true") ?true;
        case (?"false") ?false;
        case (_) null;
      };
      
      let alerts = await getSystemAlerts(resolvedFilter);
      
      var json = "{";
      json #= "\"alerts\": [";
      
      var first = true;
      for (alert in alerts.vals()) {
        if (not first) { json #= "," };
        json #= "{";
        json #= "\"id\": \"" # alert.id # "\",";
        let alertTypeText = switch (alert.kind) {
          case (#HighDisputeRate) "high_dispute_rate";
          case (#LowCompletionRate) "low_completion_rate";
          case (#SystemOverload) "system_overload";
          case (#SecurityBreach) "security_breach";
          case (#PerformanceDegradation) "performance_degradation";
          case (#Custom) "custom";
        };
        json #= "\"type\": \"" # alertTypeText # "\",";
        let severityText = switch (alert.severity) {
          case (#Critical) "critical";
          case (#High) "high";
          case (#Medium) "medium";
          case (#Low) "low";
          case (#Info) "info";
        };
        json #= "\"severity\": \"" # severityText # "\",";
        json #= "\"message\": \"" # alert.message # "\",";
        json #= "\"timestamp\": " # Nat64.toText(alert.timestamp) # ",";
        json #= "\"resolved\": " # (if (alert.resolved) "true" else "false");
        switch (alert.metadata) {
          case (?meta) json #= ", \"metadata\": \"" # meta # "\"";
          case null {};
        };
        json #= "}";
        first := false;
      };
      
      json #= "]}";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };

    // User Activity Endpoint
    if (request.method == "GET" and Text.contains(path, #text "/activity/")) {
      let parts = Text.split(path, #char '/');
      var userAddress = "";
      for (part in parts) {
        if (Text.contains(part, #text "0x") or Text.contains(part, #text "icp:")) {
          userAddress := part;
        };
      };
      
      if (userAddress == "") {
        return {
          status_code = 400;
          headers = [("Content-Type", "application/json")];
          body = Blob.toArray(Text.encodeUtf8("{\"error\": \"User address not found in path\"}"));
        }
      };
      
      let limit = getQueryParamNat(request.url, "limit", 50);
      let activity = await getUserActivity(userAddress, ?limit);
      
      var json = "{";
      json #= "\"user\": \"" # userAddress # "\",";
      json #= "\"activities\": [";
      
      var first = true;
      for (act in activity.vals()) {
        if (not first) { json #= "," };
        json #= "{";
        json #= "\"timestamp\": " # Nat64.toText(act.0) # ",";
        json #= "\"activity\": \"" # act.1 # "\"";
        json #= "}";
        first := false;
      };
      
      json #= "]}";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };
    if (request.method == "GET" and Text.contains(path, #text "/tournament/bracket/seeds/")) {
      let tournamentId = getTournamentIdFromPath(path);
      let seeds = await getTournamentBracketSeeds(tournamentId);
      
      var json = "{";
      json #= "\"tournamentId\": \"" # tournamentId # "\",";
      json #= "\"seeds\": [";
      
      var first = true;
      for (seed in seeds.vals()) {
        if (not first) { json #= "," };
        json #= "{\"player\": \"" # seed.0 # "\", \"seed\": " # Nat.toText(seed.1) # "}";
        first := false;
      };
      
      json #= "]}";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };

    if (request.method == "GET" and Text.contains(path, #text "/tournament/bracket/positions/")) {
      let tournamentId = getTournamentIdFromPath(path);
      let positions = await getTournamentBracketPositions(tournamentId);
      
      var json = "{";
      json #= "\"tournamentId\": \"" # tournamentId # "\",";
      json #= "\"positions\": [";
      
      var first = true;
      for (pos in positions.vals()) {
        if (not first) { json #= "," };
        json #= "{\"player\": \"" # pos.0 # "\", \"challengeId\": ";
        switch (pos.1) {
          case (?cid) json #= "\"" # cid # "\"";
          case null json #= "null";
        };
        json #= ", \"winner\": ";
        switch (pos.2) {
          case (?winner) json #= "\"" # winner # "\"";
          case null json #= "null";
        };
        json #= "}";
        first := false;
      };
      
      json #= "]}";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };

    if (request.method == "GET" and Text.contains(path, #text "/tournament/bracket/matches/")) {
      let tournamentId = getTournamentIdFromPath(path);
      let matchesOpt = await getCurrentBracketMatches(tournamentId);
      
      switch (matchesOpt) {
        case null {
          return {
            status_code = 404;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8("{\"error\": \"Tournament not found\"}"));
          }
        };
        case (?matches) {
          var json = "{";
          json #= "\"tournamentId\": \"" # tournamentId # "\",";
          json #= "\"matches\": [";
          
          var first = true;
          for (match in matches.vals()) {
            if (not first) { json #= "," };
            json #= "{\"round\": " # Nat.toText(match.round) # ", \"position\": " # Nat.toText(match.position) # ",";
            json #= "\"player1\": \"" # match.player1 # "\", \"player2\": \"" # match.player2 # "\",";
            json #= "\"challengeId\": ";
            switch (match.challengeId) {
              case (?cid) json #= "\"" # cid # "\"";
              case null json #= "null";
            };
            json #= ", \"winner\": ";
            switch (match.winner) {
              case (?winner) json #= "\"" # winner # "\"";
              case null json #= "null";
            };
            json #= ", \"status\": \"" # match.status # "\"}";
            first := false;
          };
          
          json #= "]}";
          
          return {
            status_code = 200;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8(json));
          }
        }
      }
    };
    
    // Challenge Expiration Endpoints
    if (request.method == "GET" and path == "/challenges/expiring") {
      let hours = getQueryParamNat(request.url, "hours", 6);
      var expiring : [(ChallengeId, ChallengeInfo)] = [];
      let now = Nat64.fromNat(Int.abs(Time.now()));
      let threshold = Nat64.fromNat(hours) * 3600; // Convert hours to seconds
      
      for ((id, challenge) in challenges.entries()) {
        if (challenge.status == 1 and now > challenge.expiresAt - threshold and now <= challenge.expiresAt) {
          expiring := Array.append<(ChallengeId, ChallengeInfo)>(expiring, [(id, challenge)]);
        };
      };
      
      let jsonResponse = challengeListToJson(expiring);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    if (request.method == "GET" and path == "/challenges/stale") {
      var stale : [(ChallengeId, ChallengeInfo)] = [];
      let now = Nat64.fromNat(Int.abs(Time.now()));
      
      for ((id, challenge) in challenges.entries()) {
        if (challenge.status == 1 and now > challenge.expiresAt and now <= challenge.expiresAt + challenge.autoResolveThreshold) {
          stale := Array.append<(ChallengeId, ChallengeInfo)>(stale, [(id, challenge)]);
        };
      };
      
      let jsonResponse = challengeListToJson(stale);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    if (request.method == "GET" and path == "/challenges/expired") {
      var expired : [ChallengeId] = [];
      let now = Nat64.fromNat(Int.abs(Time.now()));
      
      for ((id, challenge) in challenges.entries()) {
        if (challenge.status == 1 and now > challenge.expiresAt + challenge.autoResolveThreshold) {
          expired := Array.append<ChallengeId>(expired, [id]);
        };
      };
      
      var result : [(ChallengeId, ChallengeInfo)] = [];
      for (id in expired.vals()) {
        switch (challenges.get(id)) {
          case (?challenge) result := Array.append<(ChallengeId, ChallengeInfo)>(result, [(id, challenge)]);
          case null {};
        };
      };
      
      let jsonResponse = challengeListToJson(result);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Auto-resolve expired challenges endpoint (POST to trigger batch resolution)
    if (request.method == "POST" and path == "/challenges/auto-resolve") {
      // Note: This would need to be handled by a separate shared function
      // For now, return a placeholder response
      let jsonResponse = "{\"message\":\"Use the autoResolveAllExpiredChallenges function directly\"}";
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Official Games Registry Endpoint
    if (request.method == "GET" and path == "/official-games") {
      var officialGamesList : [(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })] = [];
      for ((gameId, _) in officialGames.entries()) {
        switch (gameMetadata.get(gameId)) {
          case (?metadata) { 
            officialGamesList := Array.append<(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })>(officialGamesList, [(gameId, metadata)]) 
          };
          case null {};
        }
      };
      let jsonResponse = gameListToJson(officialGamesList);
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Game Details Endpoint
    if (request.method == "GET" and Text.contains(path, #text "/game/")) {
      let gameId = getGameIdFromPath(path);
      switch (gameMetadata.get(gameId)) {
        case (?metadata) {
          let moderators = switch (gameModerators.get(gameId)) { case (?xs) xs; case null [] };
          let rules = switch (rulesByGame.get(gameId)) { case (?xs) xs; case null [] };
          let isOfficial = switch (officialGames.get(gameId)) { case (?o) o; case null false };
          let minBet = switch (minBetByGame.get(gameId)) { case (?b) b; case null 0 };
          
          let jsonResponse = "{" # 
            "\"gameId\":\"" # gameId # "\"," #
            "\"name\":\"" # metadata.name # "\"," #
            "\"description\":\"" # metadata.description # "\"," #
            "\"category\":\"" # metadata.category # "\"," #
            "\"createdBy\":\"" # metadata.createdBy # "\"," #
            "\"createdAt\":" # Nat64.toText(metadata.createdAt) # "," #
            "\"moderators\":" # addressesToJson(moderators) # "," #
            "\"rulesCount\":" # Nat.toText(rules.size()) # "," #
            "\"isOfficial\":" # (if (isOfficial) "true" else "false") # "," #
            "\"minBet\":" # Nat.toText(minBet) #
            "}";
          
          return {
            status_code = 200;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8(jsonResponse));
          }
        };
        case null {
          return {
            status_code = 404;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Game not found\"}"));
          }
        };
      }
    };
    
    // Rules Summary Endpoint
    if (request.method == "GET" and Text.contains(path, #text "/rules-summary/")) {
      let gameId = getGameIdFromPath(path);
      switch (rulesByGame.get(gameId)) {
        case (?rules) {
          var officialRule : ?Ruleset = null;
          var topVotedRule : ?Ruleset = null;
          var maxVotes = 0;
          
          for (rule in rules.vals()) {
            if (rule.official) {
              officialRule := ?rule;
            };
            if (rule.votes > maxVotes) {
              maxVotes := rule.votes;
              topVotedRule := ?rule;
            }
          };
          
          let jsonResponse = "{" #
            "\"gameId\":\"" # gameId # "\"," #
            "\"totalRules\":" # Nat.toText(rules.size()) # "," #
            "\"hasOfficialRule\":" # (if (officialRule != null) "true" else "false") # "," #
            "\"hasTopVotedRule\":" # (if (topVotedRule != null) "true" else "false") # "," #
            "\"topVotedRule\":" # (switch (topVotedRule) { case (?r) rulesetToJson(r); case null "null" }) #
            "}";
          
          return {
            status_code = 200;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8(jsonResponse));
          }
        };
        case null {
          return {
            status_code = 200;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8("{\"gameId\":\"" # gameId # "\",\"totalRules\":0,\"hasOfficialRule\":false,\"hasTopVotedRule\":false,\"topVotedRule\":null}"));
          }
        }
      }
    };
    
    // Game Moderators Endpoint
    if (request.method == "GET" and Text.contains(path, #text "/moderators/")) {
      let gameId = getGameIdFromPath(path);
      let moderators = switch (gameModerators.get(gameId)) { case (?xs) xs; case null [] };
      let jsonResponse = addressesToJson(moderators);
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(jsonResponse));
      }
    };
    
    // Popular Games Analytics Endpoint
    if (request.method == "GET" and path == "/analytics/popular-games") {
      let popularGames = await getPopularGames();
      var json = "[";
      var first = true;
      for ((gameId, count) in popularGames.vals()) {
        if (not first) { json := json # "," };
        json := json # "{\"gameId\":\"" # gameId # "\",\"tournamentCount\":" # Nat.toText(count) # "}";
        first := false;
      };
      json := json # "]";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };
    
    // Top Voted Rules Endpoint
    if (request.method == "GET" and path == "/analytics/top-rules") {
      let topRules = await getTopVotedRules();
      var json = "[";
      var first = true;
      for ((gameId, rule) in topRules.vals()) {
        if (not first) { json := json # "," };
        json := json # "{\"gameId\":\"" # gameId # "\",\"rule\":" # rulesetToJson(rule) # "}";
        first := false;
      };
      json := json # "]";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };
    
    // Rules Needing Promotion Endpoint
    if (request.method == "GET" and path == "/analytics/rules-needing-promotion") {
      let needsPromotion = await getRulesNeedingPromotion();
      var json = "[";
      var first = true;
      for ((gameId, rule) in needsPromotion.vals()) {
        if (not first) { json := json # "," };
        json := json # "{\"gameId\":\"" # gameId # "\",\"rule\":" # rulesetToJson(rule) # "}";
        first := false;
      };
      json := json # "]";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };
    
    // Tournament Refund Logs Endpoint
    if (request.method == "GET" and path == "/tournaments/refunds") {
      let tournamentId = getQueryParamText(request.url, "tournamentId", null);
      var refundLogs : [TournamentRefundLog] = [];
      
      switch (tournamentId) {
        case (?id) {
          switch (tournamentRefunds.get(id)) {
            case (?logs) { refundLogs := logs };
            case null {};
          };
        };
        case null {
          // Return all refund logs if no specific tournament
          for ((_, logs) in tournamentRefunds.entries()) {
            for (log in logs.vals()) {
              refundLogs := Array.append(refundLogs, [log]);
            };
          };
        };
      };
      
      var json = "[";
      var first = true;
      for (log in refundLogs.vals()) {
        if (not first) { json := json # "," };
        json := json # "{";
        json := json # "\"tournamentId\":\"" # log.tournamentId # "\",";
        json := json # "\"moderator\":\"" # log.moderator # "\",";
        json := json # "\"refundAmount\":" # Nat.toText(log.refundAmount) # ",";
        json := json # "\"refundToken\":\"" # log.refundToken # "\",";
        json := json # "\"refundReason\":\"" # log.refundReason # "\",";
        json := json # "\"timestamp\":" # Nat64.toText(log.timestamp) # ",";
        json := json # "\"totalRefunded\":" # Nat.toText(log.totalRefunded);
        json := json # "}";
        first := false;
      };
      json := json # "]";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };
    
    // Moderator Actions Endpoint
    if (request.method == "GET" and path == "/tournaments/moderator-actions") {
      let tournamentId = getQueryParamText(request.url, "tournamentId", null);
      var actionLogs : [ModeratorActionLog] = [];
      
      switch (tournamentId) {
        case (?id) {
          switch (moderatorActions.get(id)) {
            case (?logs) { actionLogs := logs };
            case null {};
          };
        };
        case null {
          // Return all action logs if no specific tournament
          for ((_, logs) in moderatorActions.entries()) {
            for (log in logs.vals()) {
              actionLogs := Array.append(actionLogs, [log]);
            };
          };
        };
      };
      
      var json = "[";
      var first = true;
      for (log in actionLogs.vals()) {
        if (not first) { json := json # "," };
        json := json # "{";
        json := json # "\"tournamentId\":\"" # log.tournamentId # "\",";
        json := json # "\"moderator\":\"" # log.moderator # "\",";
        let actionTypeText = switch (log.actionType) {
          case (#Cancel) "Cancel";
          case (#Disqualify) "Disqualify";
          case (#Refund) "Refund";
          case (#ExtendDeadline) "ExtendDeadline";
          case (#ForceAdvance) "ForceAdvance";
        };
        json := json # "\"actionType\":\"" # actionTypeText # "\",";
        json := json # "\"actionReason\":\"" # log.actionReason # "\",";
        json := json # "\"timestamp\":" # Nat64.toText(log.timestamp) # ",";
        json := json # "\"metadata\":\"" # log.metadata # "\"";
        json := json # "}";
        first := false;
      };
      json := json # "]";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };
    
    // Team Management Endpoints
    if (request.method == "GET" and path == "/teams") {
      let teamsList = await listTeams();
      var json = "[";
      var first = true;
      for ((teamId, team) in teamsList.vals()) {
        if (not first) { json := json # "," };
        json := json # "{";
        json := json # "\"teamId\":\"" # teamId # "\",";
        json := json # "\"name\":\"" # team.name # "\",";
        json := json # "\"captain\":\"" # team.captain # "\",";
        json := json # "\"members\":" # Nat.toText(team.members.size()) # ",";
        json := json # "\"avatar\":\"" # team.avatar # "\",";
        json := json # "\"description\":\"" # team.description # "\",";
        json := json # "\"tournamentWins\":" # Nat.toText(team.tournamentWins) # ",";
        json := json # "\"tournamentLosses\":" # Nat.toText(team.tournamentLosses) # ",";
        json := json # "\"totalEarnings\":" # Nat.toText(team.totalEarnings) # ",";
        json := json # "\"isActive\":" # (if (team.isActive) "true" else "false");
        json := json # "}";
        first := false;
      };
      json := json # "]";
      
      return {
        status_code = 200;
        headers = [("Content-Type", "application/json")];
        body = Blob.toArray(Text.encodeUtf8(json));
      }
    };
    
    if (request.method == "GET" and path == "/teams/details") {
      let teamId = getQueryParamText(request.url, "teamId", null);
      switch (teamId) {
        case (?id) {
          switch (await getTeamInfo(id)) {
            case (?team) {
              var json = "{";
              json := json # "\"teamId\":\"" # team.id # "\",";
              json := json # "\"name\":\"" # team.name # "\",";
              json := json # "\"captain\":\"" # team.captain # "\",";
              json := json # "\"members\":" # Nat.toText(team.members.size()) # ",";
              json := json # "\"avatar\":\"" # team.avatar # "\",";
              json := json # "\"description\":\"" # team.description # "\",";
              json := json # "\"gameSpecialties\":" # arrayToJson(team.gameSpecialties) # ",";
              json := json # "\"tournamentWins\":" # Nat.toText(team.tournamentWins) # ",";
              json := json # "\"tournamentLosses\":" # Nat.toText(team.tournamentLosses) # ",";
              json := json # "\"totalEarnings\":" # Nat.toText(team.totalEarnings) # ",";
              json := json # "\"isActive\":" # (if (team.isActive) "true" else "false");
              json := json # "}";
              
              return {
                status_code = 200;
                headers = [("Content-Type", "application/json")];
                body = Blob.toArray(Text.encodeUtf8(json));
              }
            };
            case null {
              return {
                status_code = 404;
                headers = [("Content-Type", "application/json")];
                body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Team not found\"}"));
              }
            };
          };
        };
        case null {
          return {
            status_code = 400;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8("{\"error\":\"teamId parameter required\"}"));
          }
        };
      };
    };
    
    if (request.method == "GET" and path == "/teams/player") {
      let player = getQueryParamText(request.url, "player", null);
      switch (player) {
        case (?addr) {
          switch (await getPlayerTeam(addr)) {
            case (?teamId) {
              return {
                status_code = 200;
                headers = [("Content-Type", "application/json")];
                body = Blob.toArray(Text.encodeUtf8("{\"teamId\":\"" # teamId # "\"}"));
              }
            };
            case null {
              return {
                status_code = 404;
                headers = [("Content-Type", "application/json")];
                body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Player not in a team\"}"));
              }
            };
          };
        };
        case null {
          return {
            status_code = 400;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8("{\"error\":\"player parameter required\"}"));
          }
        };
      };
    };
    
    // Mutual cancellation endpoint
    if (request.method == "POST" and path == "/challenges/mutual-cancel") {
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          let challengeId = extractJson(text, "challengeId");
          let player = extractJson(text, "player");
          let serviceFee = extractJson(text, "serviceFee");
          
          switch (challengeId, player, serviceFee) {
            case (?cid, ?p, ?sf) {
              let fee = switch (Nat.fromText(sf)) { case (?f) f; case null 0 };
              let success = await requestMutualCancel(cid, p, fee);
              
              if (success) {
                return {
                  status_code = 200;
                  headers = [("Content-Type", "application/json")];
                  body = Blob.toArray(Text.encodeUtf8("{\"success\":true,\"message\":\"Challenge mutually cancelled\"}"));
                }
              } else {
                return {
                  status_code = 400;
                  headers = [("Content-Type", "application/json")];
                  body = Blob.toArray(Text.encodeUtf8("{\"success\":false,\"message\":\"Failed to cancel challenge\"}"));
                }
              }
            };
            case _ {
              return {
                status_code = 400;
                headers = [("Content-Type", "application/json")];
                body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Missing required parameters\"}"));
              }
            };
          }
        };
        case null {
          return {
            status_code = 400;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Invalid request body\"}"));
          }
        }
      }
    };


    if (request.method == "POST" and path == "/challenges/payout/claim") {
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          let challengeId = extractJson(text, "challengeId");
          let potT = extractJson(text, "pot");
          let winner = extractJson(text, "winner");
          let feeT = extractJson(text, "serviceFee");
          switch (challengeId, potT, winner, feeT) {
            case (?cid, ?pt, ?w, ?ft) {
              let pot = switch (Nat.fromText(pt)) { case (?n) n; case null 0 };
              let fee = switch (Nat.fromText(ft)) { case (?n) n; case null 0 };
              let ok = await claimChallenge(cid, pot, w, fee);
              if (ok) { return { status_code = 200; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"success\":true}")) } } else { return { status_code = 400; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"claim failed\"}")) } }
            };
            case _ { return { status_code = 400; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid fields\"}")) } }
          }
        };
        case null { return { status_code = 400; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid body\"}")) } }
      }
    };

    if (request.method == "POST" and path == "/challenges/set-token") {
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          let challengeId = extractJson(text, "challengeId");
          let tokenType = extractJson(text, "tokenType"); // ICP | ICRC
          let canisterId = extractJson(text, "canisterId");
          let mint = extractJson(text, "mint");
          switch (challengeId, tokenType) {
            case (?cid, ?tt) {
              let composed = if (tt == "ICRC") {
                switch (canisterId) { case (?c) { "ICRC:" # c }; case null { "ICRC" } }
              } else { tt };
              switch (challenges.get(cid)) {
                case (?c) { challenges.put(cid, { c with payToken = composed });
                  return { status_code = 200; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"success\":true}")) } };
                case null {
                  return { status_code = 404; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"challenge not found\"}")) }
                }
              }
            };
            case _ {
              return { status_code = 400; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"challengeId, tokenType required\"}")) }
            }
          }
        };
        case null {
          return { status_code = 400; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid body\"}")) }
        }
      }
    };

    if (request.method == "POST" and path == "/tournaments/set-token") {
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          let tournamentId = extractJson(text, "tournamentId");
          let tokenType = extractJson(text, "tokenType");
          let canisterId = extractJson(text, "canisterId");
          let mint = extractJson(text, "mint");
          switch (tournamentId, tokenType) {
            case (?tid, ?tt) {
              let composed = if (tt == "ICRC") {
                switch (canisterId) { case (?c) { "ICRC:" # c }; case null { "ICRC" } }
              } else { tt };
              switch (tournaments.get(tid)) {
                case (?t) { tournaments.put(tid, { t with payToken = composed });
                  return { status_code = 200; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"success\":true}")) } };
                case null {
                  return { status_code = 404; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"tournament not found\"}")) }
                }
              }
            };
            case _ {
              return { status_code = 400; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"tournamentId, tokenType required\"}")) }
            }
          }
        };
        case null {
          return { status_code = 400; headers = [("Content-Type", "application/json")]; body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid body\"}")) }
        }
      }
    };
    
    // Apply as BaseReferee
    if (request.method == "POST" and path == "/moderators/apply") {
      let bodyText = Text.decodeUtf8(Blob.fromArray(request.body));
      switch (bodyText) {
        case (?text) {
          let address = extractJson(text, "address");
          switch (address) {
            case (?a) {
              let ok = await applyBaseReferee(a);
              if (ok) {
                return {
                  status_code = 200;
                  headers = [("Content-Type", "application/json")];
                  body = Blob.toArray(Text.encodeUtf8("{\"success\":true}"));
                }
              } else {
                return {
                  status_code = 400;
                  headers = [("Content-Type", "application/json")];
                  body = Blob.toArray(Text.encodeUtf8("{\"success\":false}"));
                }
              }
            };
            case null {
              return {
                status_code = 400;
                headers = [("Content-Type", "application/json")];
                body = Blob.toArray(Text.encodeUtf8("{\"error\":\"address required\"}"));
              }
            }
          }
        };
        case null {
          return {
            status_code = 400;
            headers = [("Content-Type", "application/json")];
            body = Blob.toArray(Text.encodeUtf8("{\"error\":\"invalid body\"}"));
          }
        }
      }
    };
    
    
    // 404 Not Found
    return {
      status_code = 404;
      headers = [("Content-Type", "application/json")];
      body = Blob.toArray(Text.encodeUtf8("{\"error\":\"Endpoint not found\"}"));
    }
  };

  // Minimal query handler for Web4
  public query func http_request(request : {
    method : Text;
    url : Text;
    headers : [(Text, Text)];
    body : [Nat8];
  }) : async {
    status_code : Nat16;
    headers : [(Text, Text)];
    body : [Nat8];
  } {
    return {
      status_code = 200;
      headers = [("Content-Type", "application/json")];
      body = Blob.toArray(Text.encodeUtf8("{\"status\":\"ok\"}"));
    };
  };

  // Helper functions for JSON serialization
  func getGameIdFromPath(path : Text) : Text {
    // Extract game ID from path like "/rules/game123"
    let parts = Text.split(path, #char '/');
    var gameId = "";
    for (part in parts) {
      if (part != "" and part != "rules" and part != "official") {
        gameId := part;
        return gameId;
      }
    };
    gameId
  };

  func gameListToJson(games : [(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })]) : Text {
    var json = "[";
    var first = true;
    for ((gameId, metadata) in games.vals()) {
      if (not first) { json := json # "," };
      json := json # "{\"gameId\":\"" # gameId # "\",\"name\":\"" # metadata.name # "\",\"description\":\"" # metadata.description # "\",\"category\":\"" # metadata.category # "\",\"createdBy\":\"" # metadata.createdBy # "\",\"createdAt\":" # Nat64.toText(metadata.createdAt) # "}";
      first := false;
    };
    json # "]"
  };

  func rulesListToJson(rules : [Ruleset]) : Text {
    var json = "[";
    var first = true;
    for (rule in rules.vals()) {
      if (not first) { json := json # "," };
      json := json # "{\"id\":" # Nat.toText(rule.id) # ",\"title\":\"" # rule.title # "\",\"settings\":\"" # rule.settings # "\",\"votes\":" # Nat.toText(rule.votes) # ",\"official\":" # (if (rule.official) "true" else "false") # "}";
      first := false;
    };
    json # "]"
  };

  func rulesetToJson(rule : Ruleset) : Text {
    "{\"id\":" # Nat.toText(rule.id) # ",\"title\":\"" # rule.title # "\",\"settings\":\"" # rule.settings # "\",\"votes\":" # Nat.toText(rule.votes) # ",\"official\":" # (if (rule.official) "true" else "false") # "}"
  };

  func tokensListToJson(tokens : [(Text, TokenInfo)]) : Text {
    var json = "[";
    var first = true;
    for ((tokenId, info) in tokens.vals()) {
      if (not first) { json := json # "," };
      json := json # "{\"tokenId\":\"" # tokenId # "\",\"name\":\"" # info.name # "\",\"symbol\":\"" # info.symbol # "\",\"decimals\":" # Nat8.toText(info.decimals) # ",\"fee\":" # Nat.toText(info.fee) # "}";
      first := false;
    };
    json # "]"
  };

  func treasuryTransactionsToJson(transactions : [TreasuryTransaction]) : Text {
    var json = "[";
    var first = true;
    for (tx in transactions.vals()) {
      if (not first) { json := json # "," };
      let txType = switch (tx.transactionType) {
        case (#Deposit) "deposit";
        case (#Withdrawal) "withdrawal";
        case (#RakeCollection) "rake";
        case (#PrizeDistribution) "prize";
        case (#PlatformFee) "fee";
        case (#TreasuryAllocation) "allocation";
      };
      
      let fromAddr = switch (tx.fromAddress) {
        case (?addr) "\"" # addr # "\"";
        case null "null";
      };
      
      let toAddr = switch (tx.toAddress) {
        case (?addr) "\"" # addr # "\"";
        case null "null";
      };
      
      let challengeId = switch (tx.challengeId) {
        case (?id) "\"" # id # "\"";
        case null "null";
      };
      
      let tournamentId = switch (tx.tournamentId) {
        case (?id) "\"" # id # "\"";
        case null "null";
      };
      
      json := json # "{\"id\":\"" # tx.id # "\",\"timestamp\":" # Nat64.toText(tx.timestamp) # ",\"type\":\"" # txType # "\",\"token\":\"" # tx.tokenType # "\",\"amount\":" # Nat.toText(tx.amount) # ",\"fromAddress\":" # fromAddr # ",\"toAddress\":" # toAddr # ",\"challengeId\":" # challengeId # ",\"tournamentId\":" # tournamentId # ",\"description\":\"" # tx.description # "\"}";
      first := false;
    };
    json # "]"
  };

  func treasurySummaryToJson(summary : [(Text, Nat)]) : Text {
    var json = "[";
    var first = true;
    for ((token, balance) in summary.vals()) {
      if (not first) { json := json # "," };
      json := json # "{\"token\":\"" # token # "\",\"balance\":" # Nat.toText(balance) # "}";
      first := false;
    };
    json # "]"
  };

  func getQueryParam(url : Text, param : Text) : ?Text {
    // Parse URL query parameters
    let parts = Text.split(url, #char '?');
    var queryString = "";
    for (part in parts) {
      queryString := part;
    };
    
    if (queryString == url) { return null }; // No query string
    
    let params = Text.split(queryString, #char '&');
    for (paramPair in params) {
      let pairParts = Text.split(paramPair, #char '=');
      var key = "";
      var value = "";
      var isKey = true;
      for (part in pairParts) {
        if (isKey) {
          key := part;
          isKey := false;
        } else {
          value := part;
        };
      };
      if (key == param) {
        return ?value;
      };
    };
    null
  };
  
  func getQueryParamNat(url : Text, param : Text, defaultValue : Nat) : Nat {
    switch (getQueryParam(url, param)) {
      case (?value) {
        switch (Nat.fromText(value)) {
          case (?n) n;
          case null defaultValue;
        }
      };
      case null defaultValue;
    }
  };
  
  func getTokenIdFromPath(path : Text) : Text {
    // Extract token ID from path like "/treasury/balance/ICP"
    let parts = Text.split(path, #char '/');
    var tokenId = "";
    var foundBalance = false;
    for (part in parts) {
      if (foundBalance and part != "") {
        tokenId := part;
        return tokenId;
      };
      if (part == "balance") {
        foundBalance := true;
      };
    };
    ""
  };

  func tournamentListToJson(tournaments : [(TournamentId, TournamentInfo)]) : Text {
    var json = "[";
    var first = true;
    for ((id, info) in tournaments.vals()) {
      if (not first) { json := json # "," };
      json := json # "{\"tournamentId\":\"" # id # "\",\"creator\":\"" # info.creator # "\",\"entryFee\":" # Nat.toText(info.entryFee) # ",\"maxParticipants\":" # Nat.toText(info.maxParticipants) # ",\"gameType\":\"" # info.gameType # "\",\"status\":" # Nat.toText(info.status) # ",\"totalPrizePool\":" # Nat.toText(info.totalPrizePool) # "}";
      first := false;
    };
    json # "]"
  };

  func challengeListToJson(challenges : [(ChallengeId, ChallengeInfo)]) : Text {
    var json = "[";
    var first = true;
    for ((id, info) in challenges.vals()) {
      if (not first) { json := json # "," };
      let statusName = switch (info.status) {
        case (0) "cancelled";
        case (1) "open";
        case (2) "in_progress";
        case (3) "scored";
        case (4) "confirmed";
        case (5) "disputed";
        case (6) "mutually_cancelled";
        case (_) "unknown";
      };
      json := json # "{\"challengeId\":\"" # id # "\",\"creator\":\"" # info.creator # "\",\"opponent\":\"" # info.opponent # "\",\"status\":\"" # statusName # "\",\"gameType\":\"" # info.gameType # "\",\"tournament\":\"" # info.tournament # "\"}";
      first := false;
    };
    json # "]"
  };

  func moderatorListToJson(moderators : [Moderator]) : Text {
    var json = "[";
    var first = true;
    for (mod in moderators.vals()) {
      if (not first) { json := json # "," };
      let roleName = switch (mod.role) {
        case (#BaseReferee) "BaseReferee";
        case (#VettedMod) "VettedMod";
        case (#SuperMod) "SuperMod";
        case (#AdminMod) "AdminMod";
      };
      json := json # "{\"wallet\":\"" # mod.wallet # "\",\"role\":\"" # roleName # "\",\"appointedAt\":" # Nat64.toText(mod.appointedAt) # ",\"gamesRefereed\":" # Nat.toText(mod.gamesRefereed) # ",\"disputesResolved\":" # Nat.toText(mod.disputesResolved) # ",\"upvotesReceived\":" # Nat.toText(mod.upvotesReceived) # "}";
      first := false;
    };
    json # "]"
  };

  func disputeListToJson(disputes : [Dispute]) : Text {
    var json = "[";
    var first = true;
    for (dispute in disputes.vals()) {
      if (not first) { json := json # "," };
      let statusName = switch (dispute.status) {
        case (#Active) "Active";
        case (#Resolved) "Resolved";
        case (#Cancelled) "Cancelled";
      };
      json := json # "{\"challengeId\":\"" # dispute.challengeId # "\",\"disputedBy\":\"" # dispute.disputedBy # "\",\"disputedAt\":" # Nat64.toText(dispute.disputedAt) # ",\"status\":\"" # statusName # "\",\"votes\":" # Nat.toText(dispute.votes.size()) # ",\"expiresAt\":" # Nat64.toText(dispute.expiresAt) # "}";
      first := false;
    };
    json # "]"
  };

  func addressesToJson(addresses : [Address]) : Text {
    var json = "[";
    var first = true;
    for (addr in addresses.vals()) {
      if (not first) { json := json # "," };
      json := json # "\"" # addr # "\"";
      first := false;
    };
    json # "]"
  };

  func arrayToJson(items : [Text]) : Text {
    var json = "[";
    var first = true;
    for (item in items.vals()) {
      if (not first) { json := json # "," };
      json := json # "\"" # item # "\"";
      first := false;
    };
    json # "]"
  };

  // Helper function to extract JSON values from simple JSON strings
  func extractJsonValue(jsonText : Text, key : Text) : ?Text {
    extractJson(jsonText, key)
  };

  func extractJson(jsonText : Text, key : Text) : ?Text {
    let pat = "\"" # key # "\":";
    var rest = "";
    var got = false;
    for (seg in Text.split(jsonText, #text pat)) {
      if (not got) { got := true } else { if (Text.size(rest) == 0) { rest := seg } };
    };
    if (not got or Text.size(rest) == 0) { return null };

    var isQuoted = false;
    var started = false;
    var ended = false;
    var buf = "";
    for (ch in Text.toIter(rest)) {
      if (ended) {
        // do nothing
      } else if (not started) {
        if (ch == ' ' or ch == '\n' or ch == '\t') {
          // skip leading whitespace
        } else {
          started := true;
          if (ch == '\"') {
            isQuoted := true;
          } else {
            buf := buf # Char.toText(ch);
          };
        };
      } else {
        if (isQuoted) {
          if (ch == '\"') { ended := true } else { buf := buf # Char.toText(ch) };
        } else {
          if (ch == ',' or ch == '}') { ended := true } else { buf := buf # Char.toText(ch) };
        };
      };
    };
    let trimmed = do {
      var acc = "";
      var seen = false;
      for (ch in Text.toIter(buf)) {
        if (not seen and (ch == ' ' or ch == '\n' or ch == '\t')) {
        } else {
          seen := true;
          acc := acc # Char.toText(ch);
        };
      };
      acc
    };
    if (Text.size(trimmed) == 0) { null } else { ?trimmed }
  };

  // Convert allocation limits to JSON
  func allocationLimitsToJson(limits : [{ token : Text; limit : Nat; current : Nat }]) : Text {
    var json = "{\"allocations\":[";
    var first = true;
    for (limit in limits.vals()) {
      if (not first) { json := json # "," };
      json := json # "{\"token\":\"" # limit.token # "\",\"limit\":" # Nat.toText(limit.limit) # ",\"current\":" # Nat.toText(limit.current) # "}";
      first := false;
    };
    json # "]}"
  };

  

  public query func listAllModerators() : async [Moderator] {
    var moderatorList : [Moderator] = [];
    for (mod in moderators.vals()) {
      moderatorList := Array.append<Moderator>(moderatorList, [mod]);
    };
    moderatorList
  };

  // Enhanced rules and games analytics
  public query func getPopularGames() : async [(Text, Nat)] {
    var gamePopularity : [(Text, Nat)] = [];
    
    // Count tournaments per game
    for ((tournamentId, tournament) in tournaments.entries()) {
      let gameType = tournament.gameType;
      var found = false;
      var updatedList : [(Text, Nat)] = [];
      
      for ((gameId, count) in gamePopularity.vals()) {
        if (gameId == gameType) {
          updatedList := Array.append<(Text, Nat)>(updatedList, [(gameId, count + 1)]);
          found := true;
        } else {
          updatedList := Array.append<(Text, Nat)>(updatedList, [(gameId, count)]);
        }
      };
      
      if (not found) {
        gamePopularity := Array.append<(Text, Nat)>(gamePopularity, [(gameType, 1)]);
      } else {
        gamePopularity := updatedList;
      };
    };
    
    // Sort by popularity (descending)
    gamePopularity := Array.sort<(Text, Nat)>(gamePopularity, func (a : (Text, Nat), b : (Text, Nat)) : Order.Order {
      if (a.1 > b.1) { #less } else if (a.1 < b.1) { #greater } else { #equal }
    });
    
    gamePopularity
  };

  public query func getTopVotedRules() : async [(Text, Ruleset)] {
    var topRules : [(Text, Ruleset)] = [];
    
    for ((gameId, rules) in rulesByGame.entries()) {
      var maxVotes = 0;
      var topRule : ?Ruleset = null;
      
      for (rule in rules.vals()) {
        if (rule.votes > maxVotes) {
          maxVotes := rule.votes;
          topRule := ?rule;
        }
      };
      
      switch (topRule) {
        case (?rule) {
          topRules := Array.append<(Text, Ruleset)>(topRules, [(gameId, rule)]);
        };
        case null {};
      };
    };
    
    // Sort by votes (descending)
    topRules := Array.sort<(Text, Ruleset)>(topRules, func (a : (Text, Ruleset), b : (Text, Ruleset)) : Order.Order {
      if (a.1.votes > b.1.votes) { #less } else if (a.1.votes < b.1.votes) { #greater } else { #equal }
    });
    
    topRules
  };

  public query func getRulesNeedingPromotion() : async [(Text, Ruleset)] {
    var needsPromotion : [(Text, Ruleset)] = [];
    
    for ((gameId, rules) in rulesByGame.entries()) {
      var hasOfficial = false;
      var topVoted : ?Ruleset = null;
      var maxVotes = 0;
      
      // Find official rule and top voted rule
      for (rule in rules.vals()) {
        if (rule.official) {
          hasOfficial := true;
        };
        if (rule.votes > maxVotes) {
          maxVotes := rule.votes;
          topVoted := ?rule;
        }
      };
      
      // If no official rule and we have a top voted rule with sufficient votes
      if (not hasOfficial) {
        switch (topVoted) {
          case (?rule) {
            if (rule.votes >= 3) { // Minimum 3 votes to be considered for promotion
              needsPromotion := Array.append<(Text, Ruleset)>(needsPromotion, [(gameId, rule)]);
            }
          };
          case null {};
        };
      };
    };
    needsPromotion
  };

  // ── Device sync (multi-II: primary + aliases) ─────────────────────
  // alias → primary
  private transient var devicePrimary = HashMap.HashMap<Principal, Principal>(0, Principal.equal, Principal.hash);
  // primary → aliases
  private transient var deviceAliases = HashMap.HashMap<Principal, [Principal]>(0, Principal.equal, Principal.hash);
  private transient var syncCodes = HashMap.HashMap<Text, (Principal, Int)>(0, Text.equal, Text.hash);
  private transient var syncCodeCounter : Nat = 0;
  // primary → linked Betable principal text
  private transient var linkedBetableByPrimary = HashMap.HashMap<Principal, Text>(0, Principal.equal, Principal.hash);
  // primary → linked Afta principal text
  private transient var linkedAftaByPrimary = HashMap.HashMap<Principal, Text>(0, Principal.equal, Principal.hash);

  private let SYNC_CODE_TTL_NS : Int = 10 * 60 * 1_000_000_000;

  private func resolvePrimary(p : Principal) : Principal {
    switch (devicePrimary.get(p)) {
      case (?primary) { primary };
      case null { p };
    }
  };

  private func genSyncCode(_caller : Principal) : Text {
    syncCodeCounter += 1;
    let now = Time.now();
    var x : Nat = Int.abs(now) + syncCodeCounter * 9973;
    let alphabet = ["A","B","C","D","E","F","G","H","J","K","L","M","N","P","Q","R","S","T","U","V","W","X","Y","Z","2","3","4","5","6","7","8","9"];
    var s = "";
    var i = 0;
    while (i < 6) {
      let idx = x % 32;
      s #= alphabet[idx];
      x := x / 32 + 17;
      i += 1;
    };
    s
  };

  public shared({ caller }) func create_device_sync_code() : async {
    success : Bool;
    code : Text;
    expires_at : Int;
    message : Text;
  } {
    if (Principal.isAnonymous(caller)) {
      return { success = false; code = ""; expires_at = 0; message = "Connect Internet Identity first" };
    };
    let primary = resolvePrimary(caller);
    let code = genSyncCode(primary);
    let exp = Time.now() + SYNC_CODE_TTL_NS;
    syncCodes.put(code, (primary, exp));
    {
      success = true;
      code = code;
      expires_at = exp;
      message = "Enter this code on your other device within 10 minutes";
    }
  };

  public shared({ caller }) func claim_device_sync_code(code : Text) : async {
    success : Bool;
    primary : Text;
    message : Text;
  } {
    if (Principal.isAnonymous(caller)) {
      return { success = false; primary = ""; message = "Connect Internet Identity first" };
    };
    let normalized = Text.toUppercase(code);
    switch (syncCodes.get(normalized)) {
      case null {
        return { success = false; primary = ""; message = "Invalid or expired code" };
      };
      case (?(primary, exp)) {
        if (Time.now() > exp) {
          syncCodes.delete(normalized);
          return { success = false; primary = ""; message = "Code expired — generate a new one" };
        };
        if (caller == primary) {
          return {
            success = false;
            primary = Principal.toText(primary);
            message = "Already on this account";
          };
        };
        switch (deviceAliases.get(caller)) {
          case (?list) {
            if (list.size() > 0) {
              return {
                success = false;
                primary = "";
                message = "This device already has linked accounts — unlink them first";
              };
            };
          };
          case null {};
        };
        devicePrimary.put(caller, primary);
        let existing = switch (deviceAliases.get(primary)) {
          case (?list) { list };
          case null { [] };
        };
        var found = false;
        for (a in existing.vals()) {
          if (a == caller) { found := true };
        };
        if (not found) {
          deviceAliases.put(primary, Array.append(existing, [caller]));
        };
        syncCodes.delete(normalized);
        {
          success = true;
          primary = Principal.toText(primary);
          message = "Devices linked — same Gamerholic account";
        }
      };
    }
  };

  public query func get_canonical_principal(p : Principal) : async Principal {
    resolvePrimary(p)
  };

  public shared query({ caller }) func list_linked_devices() : async {
    primary : Text;
    devices : [Text];
    is_primary : Bool;
  } {
    let primary = resolvePrimary(caller);
    let aliases = switch (deviceAliases.get(primary)) {
      case (?list) { list };
      case null { [] };
    };
    var devices : [Text] = [Principal.toText(primary)];
    for (a in aliases.vals()) {
      devices := Array.append(devices, [Principal.toText(a)]);
    };
    {
      primary = Principal.toText(primary);
      devices = devices;
      is_primary = caller == primary;
    }
  };

  public shared({ caller }) func unlink_device(other : Principal) : async {
    success : Bool;
    message : Text;
  } {
    let primary = resolvePrimary(caller);
    if (other == caller and caller != primary) {
      devicePrimary.delete(caller);
      switch (deviceAliases.get(primary)) {
        case (?list) {
          deviceAliases.put(primary, Array.filter<Principal>(list, func (a) { a != caller }));
        };
        case null {};
      };
      return { success = true; message = "This device unlinked" };
    };
    if (caller != primary and other != caller) {
      return { success = false; message = "Only the primary device can unlink other devices" };
    };
    if (other == primary) {
      return { success = false; message = "Cannot unlink the primary account" };
    };
    switch (devicePrimary.get(other)) {
      case (?p) {
        if (p != primary) {
          return { success = false; message = "Device is not linked to your account" };
        };
      };
      case null {
        return { success = false; message = "Device is not linked" };
      };
    };
    devicePrimary.delete(other);
    switch (deviceAliases.get(primary)) {
      case (?list) {
        deviceAliases.put(primary, Array.filter<Principal>(list, func (a) { a != other }));
      };
      case null {};
    };
    { success = true; message = "Device unlinked" }
  };

  public shared({ caller }) func set_linked_betable_principal(betable : Text) : async {
    success : Bool;
    message : Text;
  } {
    if (Principal.isAnonymous(caller)) {
      return { success = false; message = "Not authenticated" };
    };
    if (Text.size(betable) < 10) {
      return { success = false; message = "Invalid Betable principal" };
    };
    let primary = resolvePrimary(caller);
    linkedBetableByPrimary.put(primary, betable);
    { success = true; message = "Betable linked to your Gamerholic account" }
  };

  public shared query({ caller }) func get_linked_betable_principal() : async ?Text {
    linkedBetableByPrimary.get(resolvePrimary(caller))
  };

  public shared({ caller }) func clear_linked_betable_principal() : async {
    success : Bool;
    message : Text;
  } {
    if (Principal.isAnonymous(caller)) {
      return { success = false; message = "Not authenticated" };
    };
    linkedBetableByPrimary.delete(resolvePrimary(caller));
    { success = true; message = "Betable unlinked" }
  };

  public shared({ caller }) func set_linked_afta_principal(afta : Text) : async {
    success : Bool;
    message : Text;
  } {
    if (Principal.isAnonymous(caller)) {
      return { success = false; message = "Not authenticated" };
    };
    if (Text.size(afta) < 10) {
      return { success = false; message = "Invalid Afta principal" };
    };
    linkedAftaByPrimary.put(resolvePrimary(caller), afta);
    { success = true; message = "Afta Cash linked" }
  };

  public shared query({ caller }) func get_linked_afta_principal() : async ?Text {
    linkedAftaByPrimary.get(resolvePrimary(caller))
  };

  public shared query({ caller }) func get_ownership_principals() : async [Text] {
    let primary = resolvePrimary(caller);
    var out : [Text] = [Principal.toText(primary)];
    if (caller != primary) {
      out := Array.append(out, [Principal.toText(caller)]);
    };
    switch (deviceAliases.get(primary)) {
      case (?list) {
        for (a in list.vals()) {
          out := Array.append(out, [Principal.toText(a)]);
        };
      };
      case null {};
    };
    switch (linkedAftaByPrimary.get(primary)) {
      case (?afta) { out := Array.append(out, [afta]) };
      case null {};
    };
    switch (linkedBetableByPrimary.get(primary)) {
      case (?b) { out := Array.append(out, [b]) };
      case null {};
    };
    out
  };


  // ---- stable mirrors ----

  // ============================================================================

  // UPGRADE-SAFE STATE (full persistence) - snapshot transient HashMaps/Buffers

  // into auto-stable arrays in preupgrade and rebuild in postupgrade. Verified on

  // a local replica that the runtime auto-saves non-transient vars AND runs hooks.

  // ============================================================================

  var st_arcadeSubmitPaid : [(Text, Principal)] = [];
  var st_games : [(Text, Bool)] = [];
  var st_officialGames : [(Text, Bool)] = [];
  var st_gameMetadata : [(Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 })] = [];
  var st_gameModerators : [(Text, [Address])] = [];
  var st_rulesByGame : [(Text, [Ruleset])] = [];
  var st_minBetByGame : [(Text, Nat)] = [];
  var st_lastMinBetUpdate : [(Text, Nat64)] = [];
  var st_moderators : [(Address, Moderator)] = [];
  var st_gamers : [(Address, Gamer)] = [];
  var st_gamerProfileMeta : [(Address, Text)] = [];
  var st_disputes : [(ChallengeId, Dispute)] = [];
  var st_penalties : [(Address, Penalty)] = [];
  var st_tournaments : [(TournamentId, TournamentInfo)] = [];
  var st_tournamentParticipants : [(TournamentId, [Address])] = [];
  var st_tournamentActives : [(TournamentId, [Address])] = [];
  var st_tournamentHosts : [(TournamentId, Address)] = [];
  var st_tournamentBracket : [(TournamentId, [Address])] = [];
  var st_tournamentWinners : [(TournamentId, [Address])] = [];
  var st_tournamentChildEscrows : [(TournamentId, [ChallengeId])] = [];
  var st_tournamentRefunds : [(TournamentId, [TournamentRefundLog])] = [];
  var st_moderatorActions : [(TournamentId, [ModeratorActionLog])] = [];
  var st_teams : [(TeamId, TeamInfo)] = [];
  var st_teamMembers : [(TeamId, [Address])] = [];
  var st_teamWinSplits : [(TeamId, [TeamMemberSplit])] = [];
  var st_teamInvitations : [(Address, [TeamInvitation])] = [];
  var st_playerTeams : [(Address, TeamId)] = [];
  var st_teamTournaments : [(TeamId, [TournamentId])] = [];
  var st_tournamentWinningTeam : [(TournamentId, TeamId)] = [];
  var st_challenges : [(ChallengeId, ChallengeInfo)] = [];
  var st_challengeParticipants : [(ChallengeId, [Address])] = [];
  var st_rooms : [(RoomId, RoomInfo)] = [];
  var st_roomChallenges : [(RoomId, [ChallengeId])] = [];
  var st_roomChallengeInfo : [(ChallengeId, RoomChallengeInfo)] = [];
  var st_roomPlayerStats : [(Text, RoomPlayerStats)] = [];
  var st_playerRoomStats : [(Address, [RoomId])] = [];
  var st_roomLeaderboard : [(Address, RoomLeaderboardEntry)] = [];
  var st_treasuryTransactions : [(Text, TreasuryTransaction)] = [];
  var st_supportedTokens : [(Text, TokenInfo)] = [];
  var st_videoEvidences : [(ChallengeId, [VideoEvidence])] = [];
  var st_challengeFunding : [(ChallengeId, { challengerFunded : Bool; opponentFunded : Bool })] = [];
  var st_tournamentPayments : [(TournamentId, [Address])] = [];
  var st_settlementsT : [(TournamentId, Settlement)] = [];
  var st_settlementsCh : [(ChallengeId, Settlement)] = [];
  var st_hostEarnings : [(Address, Nat)] = [];
  var st_tournamentRounds : [(TournamentId, [[ChallengeId]])] = [];
  var st_tournamentSeeds : [(TournamentId, [(Address, Nat)])] = [];
  var st_tournamentBracketPositions : [(TournamentId, [(Address, ?ChallengeId, ?Address)])] = [];
  var st_tournamentBracketSeeds : [(TournamentId, [(Address, Nat)])] = [];
  var st_tournamentBracketProgression : [(TournamentId, [(Nat, Nat, Nat)])] = [];
  var st_cblBracketRounds : [(TournamentId, [[ChallengeId]])] = [];
  var st_cblFixtureWinners : [(Text, Address)] = [];
  var st_cblFixtureReceipts : [(Text, Text)] = [];
  var st_treasuryTransactionList : [TreasuryTransaction] = [];

  system func preupgrade() {
    st_arcadeSubmitPaid := Iter.toArray(arcadeSubmitPaid.entries());
    st_games := Iter.toArray(games.entries());
    st_officialGames := Iter.toArray(officialGames.entries());
    st_gameMetadata := Iter.toArray(gameMetadata.entries());
    st_gameModerators := Iter.toArray(gameModerators.entries());
    st_rulesByGame := Iter.toArray(rulesByGame.entries());
    st_minBetByGame := Iter.toArray(minBetByGame.entries());
    st_lastMinBetUpdate := Iter.toArray(lastMinBetUpdate.entries());
    st_moderators := Iter.toArray(moderators.entries());
    st_gamers := Iter.toArray(gamers.entries());
    st_gamerProfileMeta := Iter.toArray(gamerProfileMeta.entries());
    st_disputes := Iter.toArray(disputes.entries());
    st_penalties := Iter.toArray(penalties.entries());
    st_tournaments := Iter.toArray(tournaments.entries());
    st_tournamentParticipants := Iter.toArray(tournamentParticipants.entries());
    st_tournamentActives := Iter.toArray(tournamentActives.entries());
    st_tournamentHosts := Iter.toArray(tournamentHosts.entries());
    st_tournamentBracket := Iter.toArray(tournamentBracket.entries());
    st_tournamentWinners := Iter.toArray(tournamentWinners.entries());
    st_tournamentChildEscrows := Iter.toArray(tournamentChildEscrows.entries());
    st_tournamentRefunds := Iter.toArray(tournamentRefunds.entries());
    st_moderatorActions := Iter.toArray(moderatorActions.entries());
    st_teams := Iter.toArray(teams.entries());
    st_teamMembers := Iter.toArray(teamMembers.entries());
    st_teamWinSplits := Iter.toArray(teamWinSplits.entries());
    st_teamInvitations := Iter.toArray(teamInvitations.entries());
    st_playerTeams := Iter.toArray(playerTeams.entries());
    st_teamTournaments := Iter.toArray(teamTournaments.entries());
    st_tournamentWinningTeam := Iter.toArray(tournamentWinningTeam.entries());
    st_challenges := Iter.toArray(challenges.entries());
    st_challengeParticipants := Iter.toArray(challengeParticipants.entries());
    st_rooms := Iter.toArray(rooms.entries());
    st_roomChallenges := Iter.toArray(roomChallenges.entries());
    st_roomChallengeInfo := Iter.toArray(roomChallengeInfo.entries());
    st_roomPlayerStats := Iter.toArray(roomPlayerStats.entries());
    st_playerRoomStats := Iter.toArray(playerRoomStats.entries());
    st_roomLeaderboard := Iter.toArray(roomLeaderboard.entries());
    st_treasuryTransactions := Iter.toArray(treasuryTransactions.entries());
    st_supportedTokens := Iter.toArray(supportedTokens.entries());
    st_videoEvidences := Iter.toArray(videoEvidences.entries());
    st_challengeFunding := Iter.toArray(challengeFunding.entries());
    st_tournamentPayments := Iter.toArray(tournamentPayments.entries());
    st_settlementsT := Iter.toArray(settlementsT.entries());
    st_settlementsCh := Iter.toArray(settlementsCh.entries());
    st_hostEarnings := Iter.toArray(hostEarnings.entries());
    st_tournamentRounds := Iter.toArray(tournamentRounds.entries());
    st_tournamentSeeds := Iter.toArray(tournamentSeeds.entries());
    st_tournamentBracketPositions := Iter.toArray(tournamentBracketPositions.entries());
    st_tournamentBracketSeeds := Iter.toArray(tournamentBracketSeeds.entries());
    st_tournamentBracketProgression := Iter.toArray(tournamentBracketProgression.entries());
    st_cblBracketRounds := Iter.toArray(cblBracketRounds.entries());
    st_cblFixtureWinners := Iter.toArray(cblFixtureWinners.entries());
    st_cblFixtureReceipts := Iter.toArray(cblFixtureReceipts.entries());
    st_treasuryTransactionList := Buffer.toArray<TreasuryTransaction>(treasuryTransactionList);
  };

  system func postupgrade() {
    let fr_arcadeSubmitPaid = HashMap.HashMap<Text, Principal>(st_arcadeSubmitPaid.size(), Text.equal, Text.hash);
    for ((k, v) in st_arcadeSubmitPaid.vals()) { fr_arcadeSubmitPaid.put(k, v) };
    arcadeSubmitPaid := fr_arcadeSubmitPaid;
    let fr_games = HashMap.HashMap<Text, Bool>(st_games.size(), Text.equal, Text.hash);
    for ((k, v) in st_games.vals()) { fr_games.put(k, v) };
    games := fr_games;
    let fr_officialGames = HashMap.HashMap<Text, Bool>(st_officialGames.size(), Text.equal, Text.hash);
    for ((k, v) in st_officialGames.vals()) { fr_officialGames.put(k, v) };
    officialGames := fr_officialGames;
    let fr_gameMetadata = HashMap.HashMap<Text, { name : Text; description : Text; category : Text; createdBy : Address; createdAt : Nat64 }>(st_gameMetadata.size(), Text.equal, Text.hash);
    for ((k, v) in st_gameMetadata.vals()) { fr_gameMetadata.put(k, v) };
    gameMetadata := fr_gameMetadata;
    let fr_gameModerators = HashMap.HashMap<Text, [Address]>(st_gameModerators.size(), Text.equal, Text.hash);
    for ((k, v) in st_gameModerators.vals()) { fr_gameModerators.put(k, v) };
    gameModerators := fr_gameModerators;
    let fr_rulesByGame = HashMap.HashMap<Text, [Ruleset]>(st_rulesByGame.size(), Text.equal, Text.hash);
    for ((k, v) in st_rulesByGame.vals()) { fr_rulesByGame.put(k, v) };
    rulesByGame := fr_rulesByGame;
    let fr_minBetByGame = HashMap.HashMap<Text, Nat>(st_minBetByGame.size(), Text.equal, Text.hash);
    for ((k, v) in st_minBetByGame.vals()) { fr_minBetByGame.put(k, v) };
    minBetByGame := fr_minBetByGame;
    let fr_lastMinBetUpdate = HashMap.HashMap<Text, Nat64>(st_lastMinBetUpdate.size(), Text.equal, Text.hash);
    for ((k, v) in st_lastMinBetUpdate.vals()) { fr_lastMinBetUpdate.put(k, v) };
    lastMinBetUpdate := fr_lastMinBetUpdate;
    let fr_moderators = HashMap.HashMap<Address, Moderator>(st_moderators.size(), Text.equal, Text.hash);
    for ((k, v) in st_moderators.vals()) { fr_moderators.put(k, v) };
    moderators := fr_moderators;
    let fr_gamers = HashMap.HashMap<Address, Gamer>(st_gamers.size(), Text.equal, Text.hash);
    for ((k, v) in st_gamers.vals()) { fr_gamers.put(k, v) };
    gamers := fr_gamers;
    let fr_gamerProfileMeta = HashMap.HashMap<Address, Text>(st_gamerProfileMeta.size(), Text.equal, Text.hash);
    for ((k, v) in st_gamerProfileMeta.vals()) { fr_gamerProfileMeta.put(k, v) };
    gamerProfileMeta := fr_gamerProfileMeta;
    let fr_disputes = HashMap.HashMap<ChallengeId, Dispute>(st_disputes.size(), Text.equal, Text.hash);
    for ((k, v) in st_disputes.vals()) { fr_disputes.put(k, v) };
    disputes := fr_disputes;
    let fr_penalties = HashMap.HashMap<Address, Penalty>(st_penalties.size(), Text.equal, Text.hash);
    for ((k, v) in st_penalties.vals()) { fr_penalties.put(k, v) };
    penalties := fr_penalties;
    let fr_tournaments = HashMap.HashMap<TournamentId, TournamentInfo>(st_tournaments.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournaments.vals()) { fr_tournaments.put(k, v) };
    tournaments := fr_tournaments;
    let fr_tournamentParticipants = HashMap.HashMap<TournamentId, [Address]>(st_tournamentParticipants.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentParticipants.vals()) { fr_tournamentParticipants.put(k, v) };
    tournamentParticipants := fr_tournamentParticipants;
    let fr_tournamentActives = HashMap.HashMap<TournamentId, [Address]>(st_tournamentActives.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentActives.vals()) { fr_tournamentActives.put(k, v) };
    tournamentActives := fr_tournamentActives;
    let fr_tournamentHosts = HashMap.HashMap<TournamentId, Address>(st_tournamentHosts.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentHosts.vals()) { fr_tournamentHosts.put(k, v) };
    tournamentHosts := fr_tournamentHosts;
    let fr_tournamentBracket = HashMap.HashMap<TournamentId, [Address]>(st_tournamentBracket.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentBracket.vals()) { fr_tournamentBracket.put(k, v) };
    tournamentBracket := fr_tournamentBracket;
    let fr_tournamentWinners = HashMap.HashMap<TournamentId, [Address]>(st_tournamentWinners.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentWinners.vals()) { fr_tournamentWinners.put(k, v) };
    tournamentWinners := fr_tournamentWinners;
    let fr_tournamentChildEscrows = HashMap.HashMap<TournamentId, [ChallengeId]>(st_tournamentChildEscrows.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentChildEscrows.vals()) { fr_tournamentChildEscrows.put(k, v) };
    tournamentChildEscrows := fr_tournamentChildEscrows;
    let fr_tournamentRefunds = HashMap.HashMap<TournamentId, [TournamentRefundLog]>(st_tournamentRefunds.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentRefunds.vals()) { fr_tournamentRefunds.put(k, v) };
    tournamentRefunds := fr_tournamentRefunds;
    let fr_moderatorActions = HashMap.HashMap<TournamentId, [ModeratorActionLog]>(st_moderatorActions.size(), Text.equal, Text.hash);
    for ((k, v) in st_moderatorActions.vals()) { fr_moderatorActions.put(k, v) };
    moderatorActions := fr_moderatorActions;
    let fr_teams = HashMap.HashMap<TeamId, TeamInfo>(st_teams.size(), Text.equal, Text.hash);
    for ((k, v) in st_teams.vals()) { fr_teams.put(k, v) };
    teams := fr_teams;
    let fr_teamMembers = HashMap.HashMap<TeamId, [Address]>(st_teamMembers.size(), Text.equal, Text.hash);
    for ((k, v) in st_teamMembers.vals()) { fr_teamMembers.put(k, v) };
    teamMembers := fr_teamMembers;
    let fr_teamWinSplits = HashMap.HashMap<TeamId, [TeamMemberSplit]>(st_teamWinSplits.size(), Text.equal, Text.hash);
    for ((k, v) in st_teamWinSplits.vals()) { fr_teamWinSplits.put(k, v) };
    teamWinSplits := fr_teamWinSplits;
    let fr_teamInvitations = HashMap.HashMap<Address, [TeamInvitation]>(st_teamInvitations.size(), Text.equal, Text.hash);
    for ((k, v) in st_teamInvitations.vals()) { fr_teamInvitations.put(k, v) };
    teamInvitations := fr_teamInvitations;
    let fr_playerTeams = HashMap.HashMap<Address, TeamId>(st_playerTeams.size(), Text.equal, Text.hash);
    for ((k, v) in st_playerTeams.vals()) { fr_playerTeams.put(k, v) };
    playerTeams := fr_playerTeams;
    let fr_teamTournaments = HashMap.HashMap<TeamId, [TournamentId]>(st_teamTournaments.size(), Text.equal, Text.hash);
    for ((k, v) in st_teamTournaments.vals()) { fr_teamTournaments.put(k, v) };
    teamTournaments := fr_teamTournaments;
    let fr_tournamentWinningTeam = HashMap.HashMap<TournamentId, TeamId>(st_tournamentWinningTeam.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentWinningTeam.vals()) { fr_tournamentWinningTeam.put(k, v) };
    tournamentWinningTeam := fr_tournamentWinningTeam;
    let fr_challenges = HashMap.HashMap<ChallengeId, ChallengeInfo>(st_challenges.size(), Text.equal, Text.hash);
    for ((k, v) in st_challenges.vals()) { fr_challenges.put(k, v) };
    challenges := fr_challenges;
    let fr_challengeParticipants = HashMap.HashMap<ChallengeId, [Address]>(st_challengeParticipants.size(), Text.equal, Text.hash);
    for ((k, v) in st_challengeParticipants.vals()) { fr_challengeParticipants.put(k, v) };
    challengeParticipants := fr_challengeParticipants;
    let fr_rooms = HashMap.HashMap<RoomId, RoomInfo>(st_rooms.size(), Text.equal, Text.hash);
    for ((k, v) in st_rooms.vals()) { fr_rooms.put(k, v) };
    rooms := fr_rooms;
    let fr_roomChallenges = HashMap.HashMap<RoomId, [ChallengeId]>(st_roomChallenges.size(), Text.equal, Text.hash);
    for ((k, v) in st_roomChallenges.vals()) { fr_roomChallenges.put(k, v) };
    roomChallenges := fr_roomChallenges;
    let fr_roomChallengeInfo = HashMap.HashMap<ChallengeId, RoomChallengeInfo>(st_roomChallengeInfo.size(), Text.equal, Text.hash);
    for ((k, v) in st_roomChallengeInfo.vals()) { fr_roomChallengeInfo.put(k, v) };
    roomChallengeInfo := fr_roomChallengeInfo;
    let fr_roomPlayerStats = HashMap.HashMap<Text, RoomPlayerStats>(st_roomPlayerStats.size(), Text.equal, Text.hash);
    for ((k, v) in st_roomPlayerStats.vals()) { fr_roomPlayerStats.put(k, v) };
    roomPlayerStats := fr_roomPlayerStats;
    let fr_playerRoomStats = HashMap.HashMap<Address, [RoomId]>(st_playerRoomStats.size(), Text.equal, Text.hash);
    for ((k, v) in st_playerRoomStats.vals()) { fr_playerRoomStats.put(k, v) };
    playerRoomStats := fr_playerRoomStats;
    let fr_roomLeaderboard = HashMap.HashMap<Address, RoomLeaderboardEntry>(st_roomLeaderboard.size(), Text.equal, Text.hash);
    for ((k, v) in st_roomLeaderboard.vals()) { fr_roomLeaderboard.put(k, v) };
    roomLeaderboard := fr_roomLeaderboard;
    let fr_treasuryTransactions = HashMap.HashMap<Text, TreasuryTransaction>(st_treasuryTransactions.size(), Text.equal, Text.hash);
    for ((k, v) in st_treasuryTransactions.vals()) { fr_treasuryTransactions.put(k, v) };
    treasuryTransactions := fr_treasuryTransactions;
    let fr_supportedTokens = HashMap.HashMap<Text, TokenInfo>(st_supportedTokens.size(), Text.equal, Text.hash);
    for ((k, v) in st_supportedTokens.vals()) { fr_supportedTokens.put(k, v) };
    supportedTokens := fr_supportedTokens;
    let fr_videoEvidences = HashMap.HashMap<ChallengeId, [VideoEvidence]>(st_videoEvidences.size(), Text.equal, Text.hash);
    for ((k, v) in st_videoEvidences.vals()) { fr_videoEvidences.put(k, v) };
    videoEvidences := fr_videoEvidences;
    let fr_challengeFunding = HashMap.HashMap<ChallengeId, { challengerFunded : Bool; opponentFunded : Bool }>(st_challengeFunding.size(), Text.equal, Text.hash);
    for ((k, v) in st_challengeFunding.vals()) { fr_challengeFunding.put(k, v) };
    challengeFunding := fr_challengeFunding;
    let fr_tournamentPayments = HashMap.HashMap<TournamentId, [Address]>(st_tournamentPayments.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentPayments.vals()) { fr_tournamentPayments.put(k, v) };
    tournamentPayments := fr_tournamentPayments;
    let fr_settlementsT = HashMap.HashMap<TournamentId, Settlement>(st_settlementsT.size(), Text.equal, Text.hash);
    for ((k, v) in st_settlementsT.vals()) { fr_settlementsT.put(k, v) };
    settlementsT := fr_settlementsT;
    let fr_settlementsCh = HashMap.HashMap<ChallengeId, Settlement>(st_settlementsCh.size(), Text.equal, Text.hash);
    for ((k, v) in st_settlementsCh.vals()) { fr_settlementsCh.put(k, v) };
    settlementsCh := fr_settlementsCh;
    let fr_hostEarnings = HashMap.HashMap<Address, Nat>(st_hostEarnings.size(), Text.equal, Text.hash);
    for ((k, v) in st_hostEarnings.vals()) { fr_hostEarnings.put(k, v) };
    hostEarnings := fr_hostEarnings;
    let fr_tournamentRounds = HashMap.HashMap<TournamentId, [[ChallengeId]]>(st_tournamentRounds.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentRounds.vals()) { fr_tournamentRounds.put(k, v) };
    tournamentRounds := fr_tournamentRounds;
    let fr_tournamentSeeds = HashMap.HashMap<TournamentId, [(Address, Nat)]>(st_tournamentSeeds.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentSeeds.vals()) { fr_tournamentSeeds.put(k, v) };
    tournamentSeeds := fr_tournamentSeeds;
    let fr_tournamentBracketPositions = HashMap.HashMap<TournamentId, [(Address, ?ChallengeId, ?Address)]>(st_tournamentBracketPositions.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentBracketPositions.vals()) { fr_tournamentBracketPositions.put(k, v) };
    tournamentBracketPositions := fr_tournamentBracketPositions;
    let fr_tournamentBracketSeeds = HashMap.HashMap<TournamentId, [(Address, Nat)]>(st_tournamentBracketSeeds.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentBracketSeeds.vals()) { fr_tournamentBracketSeeds.put(k, v) };
    tournamentBracketSeeds := fr_tournamentBracketSeeds;
    let fr_tournamentBracketProgression = HashMap.HashMap<TournamentId, [(Nat, Nat, Nat)]>(st_tournamentBracketProgression.size(), Text.equal, Text.hash);
    for ((k, v) in st_tournamentBracketProgression.vals()) { fr_tournamentBracketProgression.put(k, v) };
    tournamentBracketProgression := fr_tournamentBracketProgression;
    let fr_cblBracketRounds = HashMap.HashMap<TournamentId, [[ChallengeId]]>(st_cblBracketRounds.size(), Text.equal, Text.hash);
    for ((k, v) in st_cblBracketRounds.vals()) { fr_cblBracketRounds.put(k, v) };
    cblBracketRounds := fr_cblBracketRounds;
    let fr_cblFixtureWinners = HashMap.HashMap<Text, Address>(st_cblFixtureWinners.size(), Text.equal, Text.hash);
    for ((k, v) in st_cblFixtureWinners.vals()) { fr_cblFixtureWinners.put(k, v) };
    cblFixtureWinners := fr_cblFixtureWinners;
    let fr_cblFixtureReceipts = HashMap.HashMap<Text, Text>(st_cblFixtureReceipts.size(), Text.equal, Text.hash);
    for ((k, v) in st_cblFixtureReceipts.vals()) { fr_cblFixtureReceipts.put(k, v) };
    cblFixtureReceipts := fr_cblFixtureReceipts;
    treasuryTransactionList := Buffer.fromArray<TreasuryTransaction>(st_treasuryTransactionList);
  };

  // ============================================================================
  // ============================================================================
  // PUZZLE HOLD'EM — ON-CHAIN FFA REFEREE (2–9 seats)
  // The canister owns the deck, offers, action order, side pots and winner.
  // Clients submit actions, never state; views are caller-scoped.
  // ============================================================================

  type PokerTableId = Text;
  type PokerCard = Nat8;
  type PokerOffer = { offerId : Nat8; card : PokerCard; puzzle : Text };
  type PokerTable = {
    id : PokerTableId;
    creator : Principal;
    maxPlayers : Nat;
    entryFee : Nat;
    players : [Principal];
    funded : [Bool];
    stacks : [Nat];
    holes : [[PokerCard]];
    board : [PokerCard];
    deck : [PokerCard];
    offer : [PokerOffer];
    phase : Text;
    actingSeat : ?Nat8;
    button : Nat8;
    handNo : Nat;
    pot : Nat;
    committed : [Nat];
    totalCommitted : [Nat];
    currentBet : Nat;
    lastRaise : Nat;
    acted : [Bool];
    folded : [Bool];
    allIn : [Bool];
    deadline : Nat64;
    status : Nat;
    winner : ?Nat8;
    pickOrder : [Nat8];
    picksDone : Nat;
    picksNeeded : Nat;
    transcript : [Text];
    seedReveal : Text;
    blindBaseSb : Nat;
    blindBaseBb : Nat;
    blindIntervalNs : Nat64;
    blindGrowthBps : Nat;
    blindStartedAt : Nat64;
    lastSeen : [Nat64];
    graceUsed : [Bool];
  };

  type PokerIssue = {
    id : Text;
    tableId : Text;
    reporter : Principal;
    at : Nat64;
    note : Text;
    resolved : Bool;
  };

  var pokerTables : [(PokerTableId, PokerTable)] = [];
  var pokerTableCounter : Nat = 0;
  var pokerIssues : [PokerIssue] = [];
  var pokerIssueCounter : Nat = 0;

  let POKER_START_STACK : Nat = 10_000;
  let POKER_TURN_NS : Nat64 = 300_000_000_000;
  let POKER_OFFER_SIZE : Nat = 52;
  let POKER_SB : Nat = 50;
  let POKER_BB : Nat = 100;
  let POKER_ONLINE_NS : Nat64 = 45_000_000_000;
  let POKER_GRACE_NS : Nat64 = 120_000_000_000;

  private func pokerNow() : Nat64 { Nat64.fromNat(Int.abs(Time.now())) };
  private func pmin(a : Nat, b : Nat) : Nat { if (a < b) { a } else { b } };
  private func pmax(a : Nat, b : Nat) : Nat { if (a > b) { a } else { b } };

  private func pokerGet(id : PokerTableId) : ?PokerTable {
    for ((k, v) in pokerTables.vals()) { if (k == id) { return ?v } };
    null
  };
  private func pokerPut(t : PokerTable) {
    var out : [(PokerTableId, PokerTable)] = [];
    var found = false;
    for ((k, v) in pokerTables.vals()) {
      if (k == t.id) { found := true; out := Array.append(out, [(k, t)]) }
      else { out := Array.append(out, [(k, v)]) };
    };
    if (not found) { out := Array.append(out, [(t.id, t)]) };
    pokerTables := out;
  };

  private func pnat(xs : [Nat], i : Nat, v : Nat) : [Nat] {
    Array.tabulate<Nat>(xs.size(), func(j) { if (j == i) { v } else { xs[j] } })
  };
  private func pnat64(xs : [Nat64], i : Nat, v : Nat64) : [Nat64] {
    Array.tabulate<Nat64>(xs.size(), func(j) { if (j == i) { v } else { xs[j] } })
  };
  private func pbool(xs : [Bool], i : Nat, v : Bool) : [Bool] {
    Array.tabulate<Bool>(xs.size(), func(j) { if (j == i) { v } else { xs[j] } })
  };
  private func pcards(xs : [[PokerCard]], i : Nat, v : [PokerCard]) : [[PokerCard]] {
    Array.tabulate<[PokerCard]>(xs.size(), func(j) { if (j == i) { v } else { xs[j] } })
  };
  private func pappend(xs : [PokerCard], c : PokerCard) : [PokerCard] {
    Array.append<PokerCard>(xs, [c])
  };
  private func premove(xs : [PokerCard], c : PokerCard) : [PokerCard] {
    Array.filter<PokerCard>(xs, func(x) { x != c })
  };
  private func psum(xs : [Nat]) : Nat { var n = 0; for (x in xs.vals()) { n += x }; n };
  private func pokerMaxCommitted(t : PokerTable) : Nat {
    var m = 0; var i = 0;
    while (i < t.maxPlayers) { if (pokerSeated(t, i) and t.committed[i] > m) { m := t.committed[i] }; i += 1 };
    m
  };

  private func pokerDeck() : [PokerCard] { Array.tabulate<PokerCard>(52, func(i) { Nat8.fromNat(i) }) };
  private func pokerRank(c : PokerCard) : Nat { 2 + (Nat8.toNat(c) / 4) };
  private func pokerSuit(c : PokerCard) : Nat { Nat8.toNat(c) % 4 };
  private func pokerSuitText(c : PokerCard) : Text {
    switch (pokerSuit(c)) { case 0 { "c" }; case 1 { "d" }; case 2 { "h" }; case _ { "s" } }
  };
  private func pokerRankText(c : PokerCard) : Text {
    switch (pokerRank(c)) {
      case 11 { "J" }; case 12 { "Q" }; case 13 { "K" }; case 14 { "A" };
      case (r) { Nat.toText(r) };
    }
  };
  private func pokerCardCode(c : PokerCard) : Text { pokerRankText(c) # pokerSuitText(c) };
  private func pokerPuzzle(c : PokerCard) : Text {
    let value = if (pokerRank(c) == 14) { 1 } else { pokerRank(c) };
    "{\"kind\":\"tally\",\"suit\":\"" # pokerSuitText(c) # "\",\"count\":" # Nat.toText(value) # "}"
  };
  private func pokerMakeOffer(deck : [PokerCard]) : [PokerOffer] {
    let n = pmin(deck.size(), POKER_OFFER_SIZE);
    Array.tabulate<PokerOffer>(n, func(i) {
      { offerId = Nat8.fromNat(i); card = deck[i]; puzzle = pokerPuzzle(deck[i]) }
    })
  };
  private func pokerShuffle(deck : [PokerCard], seed : Blob) : [PokerCard] {
    let rng = Random.Finite(seed);
    var cards = deck;
    var i = cards.size() - 1;
    while (i > 0) {
      let bound = i + 1;
      var j = 0;
      var ok = false;
      while (not ok) {
        switch (rng.range(6)) {
          case (?v) { if (v < bound) { j := v; ok := true } };
          case null { j := 0; ok := true };
        };
      };
      let a = cards[i];
      let b = cards[j];
      cards := Array.tabulate<PokerCard>(cards.size(), func(k) {
        if (k == i) { b } else if (k == j) { a } else { cards[k] }
      });
      i -= 1;
    };
    cards
  };

  private func pokerSeated(t : PokerTable, s : Nat) : Bool { s < t.players.size() };
  private func pokerActive(t : PokerTable, s : Nat) : Bool { pokerSeated(t, s) and t.stacks[s] > 0 };
  private func pokerInHand(t : PokerTable, s : Nat) : Bool { pokerSeated(t, s) and not t.folded[s] };
  private func pokerCanAct(t : PokerTable, s : Nat) : Bool {
    pokerInHand(t, s) and not t.allIn[s] and t.stacks[s] > 0
  };
  private func pokerActiveCount(t : PokerTable) : Nat {
    var n = 0; var i = 0;
    while (i < t.maxPlayers) { if (pokerActive(t, i)) { n += 1 }; i += 1 };
    n
  };
  private func pokerInHandCount(t : PokerTable) : Nat {
    var n = 0; var i = 0;
    while (i < t.maxPlayers) { if (pokerInHand(t, i)) { n += 1 }; i += 1 };
    n
  };
  private func pokerCanActCount(t : PokerTable) : Nat {
    var n = 0; var i = 0;
    while (i < t.maxPlayers) { if (pokerCanAct(t, i)) { n += 1 }; i += 1 };
    n
  };
  private func pokerNext(t : PokerTable, from : Nat, pred : (Nat) -> Bool) : ?Nat8 {
    var k = 1;
    while (k <= t.maxPlayers) {
      let i = (from + k) % t.maxPlayers;
      if (pred(i)) { return ?Nat8.fromNat(i) };
      k += 1;
    };
    null
  };
  private func pokerRing(t : PokerTable, from : Nat, pred : (Nat) -> Bool) : [Nat8] {
    var out : [Nat8] = [];
    var k = 1;
    while (k <= t.maxPlayers) {
      let i = (from + k) % t.maxPlayers;
      if (pred(i)) { out := Array.append<Nat8>(out, [Nat8.fromNat(i)]) };
      k += 1;
    };
    out
  };
  private func pokerPlayerSeat(t : PokerTable, caller : Principal) : ?Nat8 {
    var i = 0;
    for (p in t.players.vals()) {
      if (Principal.equal(p, caller)) { return ?Nat8.fromNat(i) };
      i += 1;
    };
    null
  };

  private func pokerOnline(t : PokerTable, s : Nat) : Bool {
    if (s >= t.maxPlayers or t.lastSeen[s] == 0) { return false };
    let now = pokerNow();
    if (t.lastSeen[s] > now) { return true };
    now - t.lastSeen[s] <= POKER_ONLINE_NS
  };
  private func pokerClearGrace(t : PokerTable) : PokerTable {
    { t with graceUsed = Array.tabulate<Bool>(t.maxPlayers, func(_) { false }) }
  };

  private func pokerCurrentBlinds(t : PokerTable) : (Nat, Nat) {
    if (t.blindStartedAt == 0) { return (t.blindBaseSb, t.blindBaseBb) };
    let now = pokerNow();
    if (now <= t.blindStartedAt) { return (t.blindBaseSb, t.blindBaseBb) };
    let elapsed = now - t.blindStartedAt;
    let level = elapsed / t.blindIntervalNs;
    var sb = t.blindBaseSb;
    var i : Nat64 = 0;
    while (i < level and sb < 100_000) {
      sb := (sb * t.blindGrowthBps) / 10000;
      i += 1;
    };
    if (sb < 1) { sb := 1 };
    (sb, sb * 2)
  };
  private func pokerBlindLevel(t : PokerTable) : Nat64 {
    if (t.blindStartedAt == 0) { return 0 };
    let now = pokerNow();
    if (now <= t.blindStartedAt) { return 0 };
    (now - t.blindStartedAt) / t.blindIntervalNs
  };

  private func pokerFinish(t : PokerTable) : PokerTable {
    let active = pokerActiveCount(t);
    let winner : ?Nat8 = if (active == 1) {
      var w : ?Nat8 = null;
      var i = 0;
      while (i < t.maxPlayers) {
        if (pokerActive(t, i)) { w := ?Nat8.fromNat(i) };
        i += 1;
      };
      w
    } else { t.winner };
    { t with
      phase = "gameOver";
      actingSeat = (null : ?Nat8);
      winner = winner;
      status = if (active <= 1) { 2 } else { 1 };
      deadline = (0 : Nat64);
      folded = Array.tabulate<Bool>(t.maxPlayers, func(i) { if (pokerActive(t, i)) { t.folded[i] } else { true } });
    }
  };

  private func pokerEndFold(t : PokerTable, winner : Nat8) : PokerTable {
    let w = Nat8.toNat(winner);
    let stacks = pnat(t.stacks, w, t.stacks[w] + t.pot);
    pokerFinish({ t with stacks = stacks; pot = 0; winner = ?winner })
  };

  private func pokerAfterAction(t : PokerTable, s : Nat) : PokerTable {
    if (pokerInHandCount(t) <= 1) {
      var w : ?Nat8 = null;
      var i = 0;
      while (i < t.maxPlayers) {
        if (pokerInHand(t, i)) { w := ?Nat8.fromNat(i) };
        i += 1;
      };
      switch (w) {
        case (?win) { return pokerEndFold(t, win) };
        case null { return t };
      }
    };
    // Round complete when every seat that can act has acted and matched.
    var complete = true;
    var i = 0;
    while (i < t.maxPlayers) {
      if (pokerCanAct(t, i)) {
        if (not t.acted[i] or t.committed[i] != t.currentBet) { complete := false };
      };
      i += 1;
    };
    if (complete) { return pokerEndStreet(t) };
    switch (pokerNext(t, s, func(i) { pokerCanAct(t, i) })) {
      case (?n) { { t with actingSeat = ?n; graceUsed = Array.tabulate<Bool>(t.maxPlayers, func(_) { false }) } };
      case null { pokerEndStreet(t) };
    }
  };

  private func pokerStartBoard(t : PokerTable, phase : Text, need : Nat) : PokerTable {
    let order = pokerRing(t, Nat8.toNat(t.button), func(i) { pokerInHand(t, i) });
    { t with
      phase = phase;
      pickOrder = order;
      picksDone = 0;
      picksNeeded = need;
      actingSeat = if (order.size() > 0) { ?order[0] } else { null };
      currentBet = pokerMaxCommitted(t);
      lastRaise = t.blindBaseBb;
      acted = Array.tabulate<Bool>(t.maxPlayers, func(_) { false });
      deadline = pokerNow() + POKER_TURN_NS;
      offer = pokerMakeOffer(t.deck);
      graceUsed = Array.tabulate<Bool>(t.maxPlayers, func(_) { false });
    }
  };

  private func pokerEndStreet(t : PokerTable) : PokerTable {
    if (pokerInHandCount(t) <= 1) {
      var w : ?Nat8 = null;
      var i = 0;
      while (i < t.maxPlayers) { if (pokerInHand(t, i)) { w := ?Nat8.fromNat(i) }; i += 1 };
      switch (w) { case (?win) { return pokerEndFold(t, win) }; case null { return t } };
    };
    switch (t.phase) {
      case "preflop" { pokerStartBoard(t, "pickingFlop", 3) };
      case "flop" { pokerStartBoard(t, "pickingTurn", 1) };
      case "turn" { pokerStartBoard(t, "pickingRiver", 1) };
      case "river" { pokerShowdown(t) };
      case _ { t };
    }
  };

  private func pokerApplyPick(t : PokerTable, seat : Nat8, offerId : Nat8) : PokerTable {
    let idx = Nat8.toNat(offerId);
    if (idx >= t.offer.size()) { return t };
    let card = t.offer[idx].card;
    let deck = premove(t.deck, card);
    let offer = pokerMakeOffer(deck);
    let picksDone = t.picksDone + 1;
    var holes = t.holes;
    var board = t.board;
    var phase = t.phase;
    var actingSeat : ?Nat8 = null;
    var picksNeeded = t.picksNeeded;
    let s = Nat8.toNat(seat);
    if (t.phase == "pickingHole") {
      holes := pcards(holes, s, pappend(holes[s], card));
      if (picksDone >= t.picksNeeded) {
        phase := "preflop";
        picksNeeded := 0;
        let sb = pokerNext(t, Nat8.toNat(t.button), func(i) { pokerActive(t, i) });
        let bb = switch (sb) { case (?x) { pokerNext(t, Nat8.toNat(x), func(i) { pokerActive(t, i) }) }; case null { null } };
        let nextActor = switch (bb) {
          case (?b) {
            if (pokerActiveCount(t) == 2) { sb } else { pokerNext(t, Nat8.toNat(b), func(i) { pokerCanAct(t, i) }) }
          };
          case null { null };
        };
        actingSeat := nextActor;
      } else {
        actingSeat := ?t.pickOrder[picksDone];
      };
    } else {
      board := pappend(board, card);
      if (picksDone >= t.picksNeeded) {
        switch (t.phase) {
          case "pickingFlop" {
            if (pokerCanActCount(t) <= 1) {
              return pokerStartBoard({ t with board = board; deck = deck; offer = offer }, "pickingTurn", 1);
            };
            phase := "flop";
            picksNeeded := 0;
          };
          case "pickingTurn" {
            if (pokerCanActCount(t) <= 1) {
              return pokerStartBoard({ t with board = board; deck = deck; offer = offer }, "pickingRiver", 1);
            };
            phase := "turn";
            picksNeeded := 0;
          };
          case "pickingRiver" {
            if (pokerCanActCount(t) <= 1) {
              return pokerShowdown({ t with board = board; deck = deck; offer = offer });
            };
            phase := "river";
            picksNeeded := 0;
          };
          case _ {};
        };
        let nextActor = switch (pokerNext(t, Nat8.toNat(t.button), func(i) { pokerCanAct(t, i) })) {
          case (?n) { ?n }; case null { null };
        };
        actingSeat := nextActor;
      } else {
        actingSeat := if (t.pickOrder.size() > 0) { ?t.pickOrder[picksDone % t.pickOrder.size()] } else { null };
      };
    };
    var next : PokerTable = {
      t with
      holes = holes;
      board = board;
      deck = deck;
      offer = offer;
      phase = phase;
      actingSeat = actingSeat;
      picksDone = picksDone;
      picksNeeded = picksNeeded;
      deadline = pokerNow() + POKER_TURN_NS;
      transcript = Array.append(t.transcript, ["pick " # Nat8.toText(seat) # " -> " # pokerCardCode(card)]);
      graceUsed = Array.tabulate<Bool>(t.maxPlayers, func(_) { false });
    };
    if (phase == "preflop") {
      var maxC = 0;
      var i = 0;
      while (i < t.maxPlayers) { if (t.committed[i] > maxC) { maxC := t.committed[i] }; i += 1 };
      next := { next with currentBet = maxC; lastRaise = maxC; acted = Array.tabulate<Bool>(t.maxPlayers, func(_) { false }) };
    };
    if (phase == "flop" or phase == "turn" or phase == "river") {
      next := { next with currentBet = pokerMaxCommitted(t); lastRaise = t.blindBaseBb; acted = Array.tabulate<Bool>(t.maxPlayers, func(_) { false }) };
    };
    next
  };

  private func pokerApplyBet(t : PokerTable, seat : Nat8, kind : Text, amount : Nat) : PokerTable {
    let s = Nat8.toNat(seat);
    if (not pokerCanAct(t, s)) { return t };
    let toCall = if (t.currentBet > t.committed[s]) { t.currentBet - t.committed[s] } else { 0 };
    if (kind == "fold") {
      return pokerAfterAction({ t with
        folded = pbool(t.folded, s, true);
        transcript = Array.append(t.transcript, ["fold " # Nat8.toText(seat)]);
      }, s);
    } else if (kind == "check") {
      if (toCall > 0) { return t };
      return pokerAfterAction({ t with
        acted = pbool(t.acted, s, true);
        transcript = Array.append(t.transcript, ["check " # Nat8.toText(seat)]);
      }, s);
    } else if (kind == "call") {
      let pay = pmin(toCall, t.stacks[s]);
      let stacks = pnat(t.stacks, s, t.stacks[s] - pay);
      let committed = pnat(t.committed, s, t.committed[s] + pay);
      let total = pnat(t.totalCommitted, s, t.totalCommitted[s] + pay);
      return pokerAfterAction({ t with
        stacks = stacks;
        committed = committed;
        totalCommitted = total;
        pot = t.pot + pay;
        acted = pbool(t.acted, s, true);
        allIn = pbool(t.allIn, s, stacks[s] == 0);
        transcript = Array.append(t.transcript, ["call " # Nat.toText(pay) # " " # Nat8.toText(seat)]);
      }, s);
    } else {
      var target = if (kind == "allin") { t.committed[s] + t.stacks[s] } else { amount };
      let maxTo = t.committed[s] + t.stacks[s];
      if (target < t.committed[s] + 1) { target := t.committed[s] + 1 };
      if (target > maxTo) { target := maxTo };
      let minTarget = if (t.currentBet == 0) { t.lastRaise } else { t.currentBet + t.lastRaise };
      if (target < minTarget and target < maxTo) { target := minTarget };
      if (target <= t.committed[s]) { return t };
      let pay = target - t.committed[s];
      let stacks = pnat(t.stacks, s, t.stacks[s] - pay);
      let committed = pnat(t.committed, s, target);
      let total = pnat(t.totalCommitted, s, t.totalCommitted[s] + pay);
      let raise = target > t.currentBet;
      let lastRaise = if (raise) { target - t.currentBet } else { t.lastRaise };
      var acted = Array.tabulate<Bool>(t.maxPlayers, func(i) { if (pokerCanAct(t, i)) { t.acted[i] } else { false } });
      if (raise) { acted := Array.tabulate<Bool>(t.maxPlayers, func(_) { false }) };
      acted := pbool(acted, s, true);
      return pokerAfterAction({ t with
        stacks = stacks;
        committed = committed;
        totalCommitted = total;
        pot = t.pot + pay;
        currentBet = if (raise) { target } else { t.currentBet };
        lastRaise = lastRaise;
        acted = acted;
        allIn = pbool(t.allIn, s, stacks[s] == 0);
        transcript = Array.append(t.transcript, [kind # " " # Nat.toText(target) # " " # Nat8.toText(seat)]);
      }, s);
    }
  };

  private func pokerBegin(t : PokerTable, seed : Blob) : PokerTable {
    let n = t.players.size();
    if (n < 2) { return t };
    let active = pokerActiveCount(t);
    if (active < 2) { return pokerFinish(t) };
    let button = Nat8.toNat(t.button);
    let sbOpt = if (active == 2) {
      if (pokerActive(t, button)) { ?Nat8.fromNat(button) } else { pokerNext(t, button, func(i) { pokerActive(t, i) }) }
    } else { pokerNext(t, button, func(i) { pokerActive(t, i) }) };
    let sb = switch (sbOpt) { case (?x) { Nat8.toNat(x) }; case null { 0 } };
    let bbOpt = pokerNext(t, sb, func(i) { pokerActive(t, i) });
    let bb = switch (bbOpt) { case (?x) { Nat8.toNat(x) }; case null { (sb + 1) % t.maxPlayers } };
    let blinds = pokerCurrentBlinds(t);
    let sbAmt = pmin(t.stacks[sb], blinds.0);
    let bbAmt = pmin(t.stacks[bb], blinds.1);
    let stacks0 = pnat(t.stacks, sb, t.stacks[sb] - sbAmt);
    let stacks1 = pnat(stacks0, bb, stacks0[bb] - bbAmt);
    var committed = Array.tabulate<Nat>(t.maxPlayers, func(_) { 0 });
    var total = Array.tabulate<Nat>(t.maxPlayers, func(_) { 0 });
    committed := pnat(committed, sb, sbAmt);
    committed := pnat(committed, bb, bbAmt);
    total := pnat(total, sb, sbAmt);
    total := pnat(total, bb, bbAmt);
    let holeOrder = Array.append<Nat8>(
      pokerRing(t, button, func(i) { pokerActive(t, i) }),
      pokerRing(t, button, func(i) { pokerActive(t, i) }),
    );
    let preflopActor = if (active == 2) { ?Nat8.fromNat(sb) } else { pokerNext(t, bb, func(i) { pokerCanAct(t, i) }) };
    let deck = pokerShuffle(pokerDeck(), seed);
    {
      t with
      stacks = stacks1;
      holes = Array.tabulate<[PokerCard]>(t.maxPlayers, func(_) { [] });
      board = [];
      deck = deck;
      offer = pokerMakeOffer(deck);
      phase = "pickingHole";
      actingSeat = if (holeOrder.size() > 0) { ?holeOrder[0] } else { preflopActor };
      button = Nat8.fromNat(button);
      handNo = t.handNo + 1;
      pot = sbAmt + bbAmt;
      committed = committed;
      totalCommitted = total;
      currentBet = pmax(sbAmt, bbAmt);
      lastRaise = pmax(sbAmt, bbAmt);
      acted = Array.tabulate<Bool>(t.maxPlayers, func(_) { false });
      folded = Array.tabulate<Bool>(t.maxPlayers, func(i) { not pokerActive(t, i) });
      allIn = Array.tabulate<Bool>(t.maxPlayers, func(i) { pokerActive(t, i) and stacks1[i] == 0 });
      deadline = pokerNow() + POKER_TURN_NS;
      status = 1;
      winner = null;
      pickOrder = holeOrder;
      picksDone = 0;
      picksNeeded = holeOrder.size();
      transcript = Array.append(t.transcript, ["hand " # Nat.toText(t.handNo + 1) # " start"]);
      seedReveal = "";
      blindStartedAt = if (t.blindStartedAt == 0) { pokerNow() } else { t.blindStartedAt };
      lastSeen = Array.tabulate<Nat64>(t.maxPlayers, func(i) { if (pokerActive(t, i)) { pokerNow() } else { 0 } });
      graceUsed = Array.tabulate<Bool>(t.maxPlayers, func(_) { false });
    }
  };

  // Evaluator (same rules as the heads-up referee).
  type PokerScore = [Nat];
  private func pokerCompare(a : PokerScore, b : PokerScore) : Int {
    var i = 0;
    while (i < 6) {
      let x = if (i < a.size()) { a[i] } else { 0 };
      let y = if (i < b.size()) { b[i] } else { 0 };
      if (x > y) { return 1 };
      if (x < y) { return -1 };
      i += 1;
    };
    0
  };
  private func pokerSortDesc(xs : [Nat]) : [Nat] {
    let a = Array.thaw<Nat>(xs);
    var i = 0;
    while (i < a.size()) {
      var j = i + 1;
      while (j < a.size()) {
        if (a[j] > a[i]) { let tmp = a[i]; a[i] := a[j]; a[j] := tmp };
        j += 1;
      };
      i += 1;
    };
    Array.freeze<Nat>(a)
  };
  private func pokerEval5(cards : [PokerCard]) : PokerScore {
    let ranks = pokerSortDesc(Array.map<PokerCard, Nat>(cards, func(c) { pokerRank(c) }));
    var counts : [Nat] = Array.tabulate<Nat>(15, func(_) { 0 });
    for (c in cards.vals()) { counts := pnat(counts, pokerRank(c), counts[pokerRank(c)] + 1) };
    let flush = pokerSuit(cards[0]) == pokerSuit(cards[1]) and pokerSuit(cards[1]) == pokerSuit(cards[2]) and pokerSuit(cards[2]) == pokerSuit(cards[3]) and pokerSuit(cards[3]) == pokerSuit(cards[4]);
    var unique : [Nat] = [];
    for (r in ranks.vals()) { if (unique.size() == 0 or unique[unique.size() - 1] != r) { unique := Array.append<Nat>(unique, [r]) } };
    var straightHigh = 0;
    if (unique.size() == 5) {
      if (unique[0] - unique[4] == 4) { straightHigh := unique[0] }
      else if (unique[0] == 14 and unique[1] == 5 and unique[2] == 4 and unique[3] == 3 and unique[4] == 2) { straightHigh := 5 };
    };
    var quad = 0; var trips1 = 0; var trips2 = 0; var pair1 = 0; var pair2 = 0;
    var r = 14;
    while (r >= 2) {
      let n = counts[r];
      if (n == 4) { quad := r }
      else if (n == 3) { if (trips1 == 0) { trips1 := r } else if (trips2 == 0) { trips2 := r } }
      else if (n == 2) { if (pair1 == 0) { pair1 := r } else if (pair2 == 0) { pair2 := r } };
      r -= 1;
    };
    if (flush and straightHigh > 0) { return [8, straightHigh, 0, 0, 0, 0] };
    if (quad > 0) {
      let kick = Array.filter<Nat>(ranks, func(x) { x != quad });
      return [7, quad, kick[0], 0, 0, 0];
    };
    if (trips1 > 0 and (pair1 > 0 or pair2 > 0 or trips2 > 0)) {
      let p = if (trips2 > 0) { trips2 } else if (pair1 > 0) { pair1 } else { pair2 };
      return [6, trips1, p, 0, 0, 0];
    };
    if (flush) { return [5, ranks[0], ranks[1], ranks[2], ranks[3], ranks[4]] };
    if (straightHigh > 0) { return [4, straightHigh, 0, 0, 0, 0] };
    if (trips1 > 0) {
      let kick = Array.filter<Nat>(ranks, func(x) { x != trips1 });
      return [3, trips1, kick[0], kick[1], 0, 0];
    };
    if (pair1 > 0 and pair2 > 0) {
      let kick = Array.filter<Nat>(ranks, func(x) { x != pair1 and x != pair2 });
      return [2, pair1, pair2, kick[0], 0, 0];
    };
    if (pair1 > 0) {
      let kick = Array.filter<Nat>(ranks, func(x) { x != pair1 });
      return [1, pair1, kick[0], kick[1], kick[2], 0];
    };
    [0, ranks[0], ranks[1], ranks[2], ranks[3], ranks[4]]
  };
  private func pokerBest(cards : [PokerCard]) : PokerScore {
    var best : PokerScore = [0, 0, 0, 0, 0, 0];
    let n = cards.size();
    var i = 0;
    while (i < n) {
      var j = i + 1;
      while (j < n) {
        var k = j + 1;
        while (k < n) {
          var l = k + 1;
          while (l < n) {
            var m = l + 1;
            while (m < n) {
              let five = [cards[i], cards[j], cards[k], cards[l], cards[m]];
              let sc = pokerEval5(five);
              if (pokerCompare(sc, best) > 0) { best := sc };
              m += 1;
            };
            l += 1;
          };
          k += 1;
        };
        j += 1;
      };
      i += 1;
    };
    best
  };

  private func pokerShowdown(t : PokerTable) : PokerTable {
    if (t.board.size() < 5) { return pokerFinish(t) };
    var levels : [Nat] = [];
    var i = 0;
    while (i < t.maxPlayers) {
      let c = t.totalCommitted[i];
      if (pokerSeated(t, i) and c > 0) {
        var exists = false;
        for (x in levels.vals()) { if (x == c) { exists := true } };
        if (not exists) { levels := Array.append<Nat>(levels, [c]) };
      };
      i += 1;
    };
    // sort ascending
    levels := pokerSortDesc(levels);
    levels := Array.tabulate<Nat>(levels.size(), func(j) { levels[levels.size() - 1 - j] });
    var prev = 0;
    var stacks = t.stacks;
    var mainWinner : ?Nat8 = null;
    var mainBest : PokerScore = [0, 0, 0, 0, 0, 0];
    for (level in levels.vals()) {
      var amount = 0;
      var j = 0;
      while (j < t.maxPlayers) {
        let c = t.totalCommitted[j];
        let hi = pmin(c, level);
        let lo = pmin(c, prev);
        if (hi > lo) { amount += hi - lo };
        j += 1;
      };
      if (amount > 0) {
        var best : PokerScore = [0, 0, 0, 0, 0, 0];
        var winners : [Nat] = [];
        var k = 0;
        while (k < t.maxPlayers) {
          if (pokerInHand(t, k) and t.totalCommitted[k] >= level) {
            let hand = Array.append<PokerCard>(t.holes[k], t.board);
            let score = pokerBest(hand);
            let cmp = pokerCompare(score, best);
            if (cmp > 0) { best := score; winners := [k] }
            else if (cmp == 0) { winners := Array.append<Nat>(winners, [k]) };
          };
          k += 1;
        };
        if (winners.size() > 0) {
          let share = amount / winners.size();
          var rem = amount % winners.size();
          for (w in winners.vals()) {
            var add = share;
            if (rem > 0) { add += 1; rem -= 1 };
            stacks := pnat(stacks, w, stacks[w] + add);
          };
          if (mainWinner == null) {
            mainWinner := ?Nat8.fromNat(winners[0]);
            mainBest := best;
          } else if (pokerCompare(best, mainBest) > 0) {
            mainWinner := ?Nat8.fromNat(winners[0]);
            mainBest := best;
          };
        };
      };
      prev := level;
    };
    let done = { t with stacks = stacks; pot = 0; winner = mainWinner; phase = "gameOver" };
    pokerFinish(done)
  };

  // ---- public API ------------------------------------------------------------

  public shared({ caller }) func createPokerTable(maxPlayers : Nat, entryFee : Nat) : async Text {
    if (maxPlayers < 2 or maxPlayers > 9) { return "Error: maxPlayers must be 2–9" };
    pokerTableCounter += 1;
    let id = "poker-" # Nat.toText(Int.abs(Time.now())) # "-" # Nat.toText(pokerTableCounter);
    if (entryFee > 0) {
      let funded = await pokerDebitEntry(id, caller, entryFee);
      if (not funded) { return "Error: buy-in debit failed — deposit ICP to your play subaccount first" };
    };
    let rb = await Random.blob();
    let bytes = Blob.toArray(rb);
    let intervalSec = 240 + (Nat8.toNat(bytes[0]) % 180);
    let growth = 12_500 + (Nat8.toNat(bytes[1]) % 2_500);
    let t : PokerTable = {
      id = id;
      creator = caller;
      maxPlayers = maxPlayers;
      entryFee = entryFee;
      players = [caller];
      funded = Array.tabulate<Bool>(maxPlayers, func(i) { i == 0 });
      stacks = Array.tabulate<Nat>(maxPlayers, func(i) { if (i == 0) { POKER_START_STACK } else { 0 } });
      holes = Array.tabulate<[PokerCard]>(maxPlayers, func(_) { [] });
      board = [];
      deck = [];
      offer = [];
      phase = "waiting";
      actingSeat = (null : ?Nat8);
      button = 0;
      handNo = 0;
      pot = 0;
      committed = Array.tabulate<Nat>(maxPlayers, func(_) { 0 });
      totalCommitted = Array.tabulate<Nat>(maxPlayers, func(_) { 0 });
      currentBet = 0;
      lastRaise = 0;
      acted = Array.tabulate<Bool>(maxPlayers, func(_) { false });
      folded = Array.tabulate<Bool>(maxPlayers, func(_) { true });
      allIn = Array.tabulate<Bool>(maxPlayers, func(_) { false });
      deadline = (0 : Nat64);
      status = 0;
      winner = (null : ?Nat8);
      pickOrder = [];
      picksDone = 0;
      picksNeeded = 0;
      transcript = [];
      seedReveal = "";
      blindBaseSb = POKER_SB;
      blindBaseBb = POKER_BB;
      blindIntervalNs = Nat64.fromNat(intervalSec) * 1_000_000_000;
      blindGrowthBps = growth;
      blindStartedAt = 0;
      lastSeen = Array.tabulate<Nat64>(maxPlayers, func(_) { 0 });
      graceUsed = Array.tabulate<Bool>(maxPlayers, func(_) { false });
    };
    pokerPut(t);
    id
  };

  private func pokerDebitEntry(id : Text, who : Principal, amount : Nat) : async Bool {
    if (amount == 0) { return true };
    let ledger = icrc1LedgerActor();
    let userSub = subaccountForPrincipal(who);
    let tableSub = subaccountForChallenge(id);
    let fee : Nat = 10_000;
    let balance = await ledger.icrc1_balance_of({ owner = Principal.fromActor(Gamerholic); subaccount = ?userSub });
    if (balance < amount + fee) { return false };
    let result = await ledger.icrc1_transfer({
      from_subaccount = ?userSub;
      to = { owner = Principal.fromActor(Gamerholic); subaccount = ?tableSub };
      amount = amount;
      fee = ?fee;
      memo = ?ledgerMemo("Poker buy-in: " # id);
      created_at_time = null;
    });
    switch (result) { case (#Ok(_)) { true }; case (#Err(_)) { false } }
  };

  public shared({ caller }) func joinPokerTable(id : PokerTableId) : async Bool {
    switch (pokerGet(id)) {
      case null { false };
      case (?t) {
        if (t.status != 0) { return false };
        if (t.players.size() >= t.maxPlayers) { return false };
        var already = false;
        for (p in t.players.vals()) { if (Principal.equal(p, caller)) { already := true } };
        if (already) { return false };
        if (t.entryFee > 0) {
          let funded = await pokerDebitEntry(id, caller, t.entryFee);
          if (not funded) { return false };
        };
        let seat = t.players.size();
        let players = Array.append<Principal>(t.players, [caller]);
        let stacks = pnat(t.stacks, seat, POKER_START_STACK);
        let funded = pbool(t.funded, seat, true);
        let lastSeen = pnat64(t.lastSeen, seat, pokerNow());
        let full = players.size() == t.maxPlayers;
        pokerPut({ t with
          players = players;
          stacks = stacks;
          funded = funded;
          lastSeen = lastSeen;
          status = if (full) { 1 } else { 0 };
          phase = if (full) { "ready" } else { "waiting" };
        });
        true
      }
    }
  };

  public shared({ caller }) func startPokerHand(id : PokerTableId) : async Bool {
    switch (pokerGet(id)) {
      case null { false };
      case (?t) {
        if (t.players.size() != t.maxPlayers) { return false };
        var allFunded = true;
        var fi = 0;
        while (fi < t.maxPlayers) { if (not t.funded[fi]) { allFunded := false }; fi += 1 };
        if (not allFunded) { return false };
        if (pokerActiveCount(t) < 2) { return false };
        if (t.phase != "ready" and t.phase != "gameOver") { return false };
        let button = if (t.handNo == 0) { 0 } else {
          switch (pokerNext(t, Nat8.toNat(t.button), func(i) { pokerActive(t, i) })) {
            case (?n) { Nat8.toNat(n) }; case null { 0 };
          }
        };
        let b1 = await Random.blob();
        let b2 = await Random.blob();
        let b3 = await Random.blob();
        let seed = Blob.fromArray(Array.append<Nat8>(
          Array.append<Nat8>(Blob.toArray(b1), Blob.toArray(b2)),
          Blob.toArray(b3),
        ));
        let next = pokerBegin({ t with button = Nat8.fromNat(button) }, seed);
        pokerPut(next);
        true
      }
    }
  };

  public shared({ caller }) func checkInPokerTable(id : PokerTableId) : async Bool {
    switch (pokerGet(id)) {
      case null { false };
      case (?t) {
        switch (pokerPlayerSeat(t, caller)) {
          case null { false };
          case (?s) {
            let now = pokerNow();
            let si = Nat8.toNat(s);
            var next = { t with lastSeen = pnat64(t.lastSeen, si, now) };
            if (t.actingSeat == s and now > t.deadline and not t.graceUsed[si]) {
              next := { next with deadline = now + POKER_GRACE_NS; graceUsed = pbool(t.graceUsed, si, true) };
            };
            pokerPut(next);
            true
          }
        }
      }
    }
  };

  public shared({ caller }) func submitPokerPick(id : PokerTableId, offerId : Nat8) : async Bool {
    switch (pokerGet(id)) {
      case null { false };
      case (?t) {
        let seat = pokerPlayerSeat(t, caller);
        switch (seat) {
          case null { false };
          case (?s) {
            switch (t.actingSeat) {
              case null { false };
              case (?a) {
                if (a != s) { return false };
                if (t.deadline != 0 and pokerNow() > t.deadline) { return false };
                if (t.phase != "pickingHole" and t.phase != "pickingFlop" and t.phase != "pickingTurn" and t.phase != "pickingRiver") { return false };
                let touched = { t with lastSeen = pnat64(t.lastSeen, Nat8.toNat(s), pokerNow()) };
                pokerPut(pokerApplyPick(touched, s, offerId));
                true
              }
            }
          }
        }
      }
    }
  };

  public shared({ caller }) func submitPokerBet(id : PokerTableId, kind : Text, amount : Nat) : async Bool {
    switch (pokerGet(id)) {
      case null { false };
      case (?t) {
        let seat = pokerPlayerSeat(t, caller);
        switch (seat) {
          case null { false };
          case (?s) {
            switch (t.actingSeat) {
              case null { false };
              case (?a) {
                if (a != s) { return false };
                if (t.deadline != 0 and pokerNow() > t.deadline) { return false };
                if (t.phase != "preflop" and t.phase != "flop" and t.phase != "turn" and t.phase != "river") { return false };
                let touched = { t with lastSeen = pnat64(t.lastSeen, Nat8.toNat(s), pokerNow()) };
                pokerPut(pokerApplyBet(touched, s, kind, amount));
                true
              }
            }
          }
        }
      }
    }
  };

  public shared func claimPokerTimeout(id : PokerTableId) : async Bool {
    switch (pokerGet(id)) {
      case null { false };
      case (?t) {
        let now = pokerNow();
        if (t.deadline == 0 or now <= t.deadline) { return false };
        switch (t.actingSeat) {
          case null { false };
          case (?a) {
            let ai = Nat8.toNat(a);
            if (not pokerOnline(t, ai) and not t.graceUsed[ai]) {
              pokerPut({ t with deadline = now + POKER_GRACE_NS; graceUsed = pbool(t.graceUsed, ai, true) });
              return true;
            };
            let next = if (t.phase == "pickingHole" or t.phase == "pickingFlop" or t.phase == "pickingTurn" or t.phase == "pickingRiver") {
              if (t.offer.size() == 0) { t } else { pokerApplyPick(t, a, 0) }
            } else if (t.phase == "preflop" or t.phase == "flop" or t.phase == "turn" or t.phase == "river") {
              pokerApplyBet(t, a, "fold", 0)
            } else { t };
            pokerPut(next);
            true
          }
        }
      }
    }
  };

  public query func getPokerTableSummary(id : PokerTableId) : async ?{
    id : Text; players : [Principal]; stacks : [Nat]; phase : Text; status : Nat; winner : ?Nat8; handNo : Nat; entryFee : Nat; maxPlayers : Nat; smallBlind : Nat; bigBlind : Nat; blindLevel : Nat64; nextBlindInMs : Nat64
  } {
    switch (pokerGet(id)) {
      case null { null };
      case (?t) {
        let b = pokerCurrentBlinds(t);
        ?{ id = t.id; players = t.players; stacks = t.stacks; phase = t.phase; status = t.status; winner = t.winner; handNo = t.handNo; entryFee = t.entryFee; maxPlayers = t.maxPlayers; smallBlind = b.0; bigBlind = b.1; blindLevel = pokerBlindLevel(t); nextBlindInMs = if (t.blindStartedAt == 0) { 0 } else { (t.blindIntervalNs - ((pokerNow() - t.blindStartedAt) % t.blindIntervalNs)) / 1_000_000 } }
      }
    }
  };

  public query({ caller }) func getPokerTableView(id : PokerTableId) : async ?{
    id : Text; seat : Nat8; players : [Principal]; stacks : [Nat]; maxPlayers : Nat;
    pot : Nat; board : [PokerCard]; holes : [PokerCard];
    offer : [{ offerId : Nat8; puzzle : Text }];
    phase : Text; actingSeat : ?Nat8; deadline : Nat64; currentBet : Nat;
    committed : [Nat]; folded : [Bool]; winner : ?Nat8; handNo : Nat; status : Nat;
    reveal : [[PokerCard]]; entryFee : Nat; smallBlind : Nat; bigBlind : Nat; blindLevel : Nat64; nextBlindInMs : Nat64;
    online : [Bool]; graceUsed : [Bool];
  } {
    switch (pokerGet(id)) {
      case null { null };
      case (?t) {
        switch (pokerPlayerSeat(t, caller)) {
          case null { null };
          case (?seat) {
            let s = Nat8.toNat(seat);
            let reveal = if (t.phase == "gameOver") { t.holes } else { [] };
            ?{
              id = t.id; seat = seat; players = t.players; stacks = t.stacks; maxPlayers = t.maxPlayers;
              pot = t.pot; board = t.board; holes = t.holes[s];
              offer = Array.map<PokerOffer, { offerId : Nat8; puzzle : Text }>(t.offer, func(o) { { offerId = o.offerId; puzzle = o.puzzle } });
              phase = t.phase; actingSeat = t.actingSeat; deadline = t.deadline; currentBet = t.currentBet;
              committed = t.committed; folded = t.folded; winner = t.winner; handNo = t.handNo; status = t.status;
              reveal = reveal; entryFee = t.entryFee;
              smallBlind = pokerCurrentBlinds(t).0; bigBlind = pokerCurrentBlinds(t).1;
              blindLevel = pokerBlindLevel(t);
              nextBlindInMs = if (t.blindStartedAt == 0) { 0 } else { (t.blindIntervalNs - ((pokerNow() - t.blindStartedAt) % t.blindIntervalNs)) / 1_000_000 };
              online = Array.tabulate<Bool>(t.maxPlayers, func(i) { pokerOnline(t, i) });
              graceUsed = t.graceUsed;
            }
          }
        }
      }
    }
  };

  public shared({ caller }) func reportPokerIssue(tableId : Text, note : Text) : async Bool {
    switch (pokerGet(tableId)) { case null { return false }; case (?_) {} };
    if (note.size() == 0 or note.size() > 500) { return false };
    pokerIssueCounter += 1;
    let issue : PokerIssue = {
      id = "pissue-" # Nat.toText(Int.abs(Time.now())) # "-" # Nat.toText(pokerIssueCounter);
      tableId = tableId; reporter = caller; at = pokerNow(); note = note; resolved = false;
    };
    pokerIssues := Array.append(pokerIssues, [issue]);
    if (pokerIssues.size() > 2000) {
      pokerIssues := Array.tabulate<PokerIssue>(2000, func(i) { pokerIssues[pokerIssues.size() - 2000 + i] });
    };
    true
  };

  public query({ caller }) func getPokerIssues() : async [PokerIssue] {
    if (not isAdminCaller(caller)) { return [] };
    pokerIssues
  };

  public shared({ caller }) func resolvePokerIssue(issueId : Text) : async Bool {
    if (not isAdminCaller(caller)) { return false };
    var found = false;
    pokerIssues := Array.map<PokerIssue, PokerIssue>(pokerIssues, func(issue) {
      if (issue.id == issueId) { found := true; { issue with resolved = true } } else { issue }
    });
    found
  };

  public shared({ caller }) func claimPokerTablePrize(id : PokerTableId) : async { ok : Bool; err : Text } {
    let key = "poker:" # id;
    if (isPayoutDone(key)) { return { ok = false; err = "Already paid out" } };
    switch (pokerGet(id)) {
      case null { { ok = false; err = "Table not found" } };
      case (?t) {
        if (t.status != 2) { return { ok = false; err = "Match is not over" } };
        var winnerSeat = 0;
        var i = 0;
        while (i < t.maxPlayers) { if (pokerActive(t, i)) { winnerSeat := i }; i += 1 };
        let winner = t.players[winnerSeat];
        if (not Principal.equal(caller, winner) and not isAdminCaller(caller)) {
          return { ok = false; err = "Unauthorized — only the match winner may claim" };
        };
        if (t.entryFee == 0) { markPayoutDone(key); return { ok = true; err = "" } };
        let tableSub = subaccountForChallenge(id);
        let ledger = icrc1LedgerActor();
        let balance = await ledger.icrc1_balance_of({ owner = Principal.fromActor(Gamerholic); subaccount = ?tableSub });
        if (balance <= 50_000) { return { ok = false; err = "Insufficient table escrow" } };
        let r = await distributeEscrowNative(tableSub, key, balance, winner, null, null, headsUpPlatformFeeBps);
        if (r.ok) { markPayoutDone(key) };
        { ok = r.ok; err = r.err }
      }
    }
  };

  public shared({ caller }) func cancelPokerTable(id : PokerTableId) : async Bool {
    let key = "poker:" # id;
    if (isPayoutDone(key)) { return false };
    switch (pokerGet(id)) {
      case null { false };
      case (?t) {
        if (not Principal.equal(t.creator, caller)) { return false };
        if (t.status != 0 or t.handNo != 0) { return false };
        if (t.entryFee > 0) {
          let tableSub = subaccountForChallenge(id);
          let ledger = icrc1LedgerActor();
          let balance = await ledger.icrc1_balance_of({ owner = Principal.fromActor(Gamerholic); subaccount = ?tableSub });
          let per = t.entryFee;
          var i = 0;
          while (i < t.players.size()) {
            if (t.funded[i]) {
              ignore await payUserPlaySub(tableSub, t.players[i], per, "Poker table refund");
            };
            i += 1;
          };
        };
        markPayoutDone(key);
        pokerPut({ t with status = 4; phase = "cancelled" });
        true
      }
    }
  };


  // ============================================================================
  // PUZZLE HOLD'EM — SINGLE-ELIMINATION BRACKET TOURNAMENTS
  // Each match is a free two-seat PokerTable. Tournament entry sits in a
  // separate escrow subaccount; the champion claims the pot once.
  // ============================================================================

  type PokerTournamentId = Text;
  type PokerBracketMatch = {
    round : Nat;
    slot : Nat;
    tableId : Text;
    a : ?Principal;
    b : ?Principal;
    winner : ?Principal;
  };
  type PokerTournament = {
    id : PokerTournamentId;
    creator : Principal;
    maxPlayers : Nat;
    rounds : Nat;
    entryFee : Nat;
    players : [Principal];
    status : Nat; // 0 open, 1 running, 2 complete, 4 cancelled
    bracket : [PokerBracketMatch];
    champion : ?Principal;
    createdAt : Nat64;
    startedAt : Nat64;
  };

  var pokerTournaments : [(PokerTournamentId, PokerTournament)] = [];
  var pokerTournamentCounter : Nat = 0;

  private func pokerTournamentGet(id : Text) : ?PokerTournament {
    for ((k, v) in pokerTournaments.vals()) { if (k == id) { return ?v } };
    null
  };
  private func pokerTournamentPut(t : PokerTournament) {
    var out : [(Text, PokerTournament)] = [];
    var found = false;
    for ((k, v) in pokerTournaments.vals()) {
      if (k == t.id) { found := true; out := Array.append(out, [(k, t)]) }
      else { out := Array.append(out, [(k, v)]) };
    };
    if (not found) { out := Array.append(out, [(t.id, t)]) };
    pokerTournaments := out;
  };
  private func pokerRounds(max : Nat) : Nat {
    var n = max; var r = 0;
    while (n > 1) { n := n / 2; r += 1 };
    r
  };
  private func pokerMatchAt(bracket : [PokerBracketMatch], round : Nat, slot : Nat) : ?PokerBracketMatch {
    for (m in bracket.vals()) { if (m.round == round and m.slot == slot) { return ?m } };
    null
  };
  private func pokerMatchSet(bracket : [PokerBracketMatch], m : PokerBracketMatch) : [PokerBracketMatch] {
    Array.map<PokerBracketMatch, PokerBracketMatch>(bracket, func(x) {
      if (x.round == m.round and x.slot == m.slot) { m } else { x }
    })
  };
  private func pokerNewMatchTable(tid : Text, m : PokerBracketMatch, a : Principal, b : Principal) : Text {
    let tableId = "ptable-" # tid # "-" # Nat.toText(m.round) # "-" # Nat.toText(m.slot);
    let now = pokerNow();
    let t : PokerTable = {
      id = tableId;
      creator = a;
      maxPlayers = 2;
      entryFee = 0;
      players = [a, b];
      funded = [true, true];
      stacks = [POKER_START_STACK, POKER_START_STACK];
      holes = [[], []];
      board = [];
      deck = [];
      offer = [];
      phase = "ready";
      actingSeat = (null : ?Nat8);
      button = 0;
      handNo = 0;
      pot = 0;
      committed = [0, 0];
      totalCommitted = [0, 0];
      currentBet = 0;
      lastRaise = 0;
      acted = [false, false];
      folded = [false, false];
      allIn = [false, false];
      deadline = (0 : Nat64);
      status = 1;
      winner = (null : ?Nat8);
      pickOrder = [];
      picksDone = 0;
      picksNeeded = 0;
      transcript = ["tournament " # tid # " match " # Nat.toText(m.round) # "." # Nat.toText(m.slot)];
      seedReveal = "";
      blindBaseSb = POKER_SB;
      blindBaseBb = POKER_BB;
      blindIntervalNs = 300_000_000_000;
      blindGrowthBps = 12_500;
      blindStartedAt = 0;
      lastSeen = [now, now];
      graceUsed = [false, false];
    };
    pokerPut(t);
    tableId
  };

  public shared({ caller }) func createPokerTournament(maxPlayers : Nat, entryFee : Nat) : async Text {
    if (maxPlayers != 2 and maxPlayers != 4 and maxPlayers != 8 and maxPlayers != 16) {
      return "Error: bracket size must be 2, 4, 8 or 16";
    };
    pokerTournamentCounter += 1;
    let id = "ptour-" # Nat.toText(Int.abs(Time.now())) # "-" # Nat.toText(pokerTournamentCounter);
    if (entryFee > 0) {
      let funded = await pokerDebitEntry(id, caller, entryFee);
      if (not funded) { return "Error: buy-in debit failed — deposit ICP to your play subaccount first" };
    };
    let t : PokerTournament = {
      id = id;
      creator = caller;
      maxPlayers = maxPlayers;
      rounds = pokerRounds(maxPlayers);
      entryFee = entryFee;
      players = [caller];
      status = 0;
      bracket = [];
      champion = (null : ?Principal);
      createdAt = pokerNow();
      startedAt = 0;
    };
    pokerTournamentPut(t);
    id
  };

  public shared({ caller }) func joinPokerTournament(id : Text) : async Bool {
    switch (pokerTournamentGet(id)) {
      case null { false };
      case (?t) {
        if (t.status != 0 or t.players.size() >= t.maxPlayers) { return false };
        for (p in t.players.vals()) { if (Principal.equal(p, caller)) { return false } };
        if (t.entryFee > 0) {
          let funded = await pokerDebitEntry(id, caller, t.entryFee);
          if (not funded) { return false };
        };
        pokerTournamentPut({ t with players = Array.append<Principal>(t.players, [caller]) });
        true
      }
    }
  };

  public shared({ caller }) func startPokerTournament(id : Text) : async Bool {
    switch (pokerTournamentGet(id)) {
      case null { false };
      case (?t) {
        if (t.status != 0 or t.players.size() != t.maxPlayers) { return false };
        if (not Principal.equal(t.creator, caller)) {
          var isPlayer = false;
          for (p in t.players.vals()) { if (Principal.equal(p, caller)) { isPlayer := true } };
          if (not isPlayer) { return false };
        };
        // Empty bracket placeholders for every round.
        var bracket : [PokerBracketMatch] = [];
        let rounds = pokerRounds(t.maxPlayers);
        var round = 1;
        var slots = t.maxPlayers / 2;
        while (round <= rounds) {
          var slot = 0;
          while (slot < slots) {
            bracket := Array.append<PokerBracketMatch>(bracket, [{ round; slot; tableId = ""; a = null; b = null; winner = null }]);
            slot += 1;
          };
          slots := slots / 2;
          round += 1;
        };
        // Round 1: create a table per pair.
        var i = 0;
        while (i < t.maxPlayers / 2) {
          let a = t.players[i * 2];
          let b = t.players[i * 2 + 1];
          let m0 : PokerBracketMatch = { round = 1; slot = i; tableId = ""; a = ?a; b = ?b; winner = null };
          let tableId = pokerNewMatchTable(id, m0, a, b);
          bracket := pokerMatchSet(bracket, { m0 with tableId = tableId });
          i += 1;
        };
        pokerTournamentPut({ t with status = 1; bracket = bracket; startedAt = pokerNow() });
        true
      }
    }
  };

  /// Permissionless: read finished match tables and advance winners. Creates
  /// the next-round table once both feeders are known.
  public shared({ caller }) func advancePokerTournament(id : Text) : async Bool {
    ignore caller;
    switch (pokerTournamentGet(id)) {
      case null { false };
      case (?t) {
        if (t.status != 1) { return false };
        var bracket = t.bracket;
        var changed = false;
        // Record winners for finished matches.
        for (m in t.bracket.vals()) {
          if (m.tableId != "" and m.winner == null) {
            switch (pokerGet(m.tableId)) {
              case (?table) {
                if (table.status == 2) {
                  var wSeat = 0;
                  var ai = 0;
                  while (ai < table.maxPlayers) { if (pokerActive(table, ai)) { wSeat := ai }; ai += 1 };
                  let wp = table.players[wSeat];
                  bracket := pokerMatchSet(bracket, { m with winner = ?wp });
                  changed := true;
                }
              };
              case null {};
            };
          }
        };
        // Propagate winners into the next round, creating a table when ready.
        for (m in bracket.vals()) {
          switch (m.winner) {
            case (?wp) {
              if (m.round < t.rounds) {
                let nextSlot = m.slot / 2;
                switch (pokerMatchAt(bracket, m.round + 1, nextSlot)) {
                  case (?next) {
                    var n = next;
                    if (m.slot % 2 == 0) { n := { n with a = ?wp } } else { n := { n with b = ?wp } };
                    bracket := pokerMatchSet(bracket, n);
                    switch (n.a, n.b) {
                      case (?a, ?b) {
                        if (n.tableId == "") {
                          let tableId = pokerNewMatchTable(id, n, a, b);
                          bracket := pokerMatchSet(bracket, { n with tableId = tableId });
                          changed := true;
                        }
                      };
                      case _ {};
                    };
                  };
                  case null {};
                };
              };
            };
            case null {};
          };
        };
        // Champion when the final has a winner.
        var champion : ?Principal = t.champion;
        var done = false;
        switch (pokerMatchAt(bracket, t.rounds, 0)) {
          case (?final) { switch (final.winner) { case (?wp) { champion := ?wp; done := true }; case null {} } };
          case null {};
        };
        pokerTournamentPut({ t with bracket = bracket; champion = champion; status = if (done) { 2 } else { 1 } });
        true
      }
    }
  };

  public query func getPokerTournament(id : Text) : async ?{
    id : Text; creator : Principal; maxPlayers : Nat; rounds : Nat; entryFee : Nat;
    players : [Principal]; status : Nat; champion : ?Principal;
    bracket : [{ round : Nat; slot : Nat; tableId : Text; a : ?Principal; b : ?Principal; winner : ?Principal }];
  } {
    switch (pokerTournamentGet(id)) {
      case null { null };
      case (?t) { ?{ id = t.id; creator = t.creator; maxPlayers = t.maxPlayers; rounds = t.rounds; entryFee = t.entryFee; players = t.players; status = t.status; champion = t.champion; bracket = t.bracket } }
    }
  };

  public shared({ caller }) func claimPokerTournamentPrize(id : Text) : async { ok : Bool; err : Text } {
    let key = "ptour:" # id;
    if (isPayoutDone(key)) { return { ok = false; err = "Already paid out" } };
    switch (pokerTournamentGet(id)) {
      case null { { ok = false; err = "Tournament not found" } };
      case (?t) {
        if (t.status != 2) { return { ok = false; err = "Tournament is not complete" } };
        let champion = switch (t.champion) { case (?p) { p }; case null { return { ok = false; err = "No champion" } } };
        if (not Principal.equal(caller, champion) and not isAdminCaller(caller)) {
          return { ok = false; err = "Unauthorized — only the champion may claim" };
        };
        if (t.entryFee == 0) { markPayoutDone(key); return { ok = true; err = "" } };
        let sub = subaccountForChallenge(id);
        let ledger = icrc1LedgerActor();
        let balance = await ledger.icrc1_balance_of({ owner = Principal.fromActor(Gamerholic); subaccount = ?sub });
        if (balance <= 50_000) { return { ok = false; err = "Insufficient tournament escrow" } };
        let r = await distributeEscrowNative(sub, key, balance, champion, null, null, headsUpPlatformFeeBps);
        if (r.ok) { markPayoutDone(key) };
        { ok = r.ok; err = r.err }
      }
    }
  };

  public shared({ caller }) func cancelPokerTournament(id : Text) : async Bool {
    let key = "ptour:" # id;
    if (isPayoutDone(key)) { return false };
    switch (pokerTournamentGet(id)) {
      case null { false };
      case (?t) {
        if (not Principal.equal(t.creator, caller) or t.status != 0) { return false };
        if (t.entryFee > 0) {
          let sub = subaccountForChallenge(id);
          let ledger = icrc1LedgerActor();
          let balance = await ledger.icrc1_balance_of({ owner = Principal.fromActor(Gamerholic); subaccount = ?sub });
          ignore balance;
          for (p in t.players.vals()) {
            ignore await payUserPlaySub(sub, p, t.entryFee, "Poker tournament refund");
          };
        };
        markPayoutDone(key);
        pokerTournamentPut({ t with status = 4 });
        true
      }
    }
  };

}
