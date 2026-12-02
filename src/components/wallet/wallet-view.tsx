"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Box,
  Flex,
  HStack,
  Heading,
  SimpleGrid,
  Spinner,
  Text,
  VStack,
} from "@chakra-ui/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  QrCode,
  RefreshCw,
  Send,
  Shield,
  Wallet,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  GhAlert,
  GhBadge,
  GhButton,
  GhField,
  GhInput,
  GhModal,
  GhSurface,
  ghToast,
} from "@/components/ui";
import { useSession } from "@/components/providers/session-context";
import { withdrawPlayIcp } from "@/lib/ic/settlement-service";
import {
  formatWhen,
  loadWallet,
  shortAccount,
  type WalletSnapshot,
} from "@/lib/ic/wallet-service";

/**
 * Wallet — the real ICP play subaccount held by gh_backend.
 *
 * owner      = the gh_backend canister
 * subaccount = the caller's principal bytes, padded to 32
 * account id = CRC32 + SHA-224 of "\x0aaccount-id" + principal + subaccount
 *
 * The legacy account id is derived client-side. The canister no longer
 * fabricates one from raw principal bytes.
 */
export function WalletView() {
  const { isLoggedIn, login, profile, principal, identity } = useSession();
  const [wallet, setWallet] = useState<WalletSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [depositOpen, setDepositOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [toPrincipal, setToPrincipal] = useState("");
  const [amount, setAmount] = useState("");
  const [sending, setSending] = useState(false);

  const refresh = useCallback(
    async (showSpinner = false) => {
      if (!isLoggedIn) {
        setWallet(null);
        return;
      }
      if (showSpinner) setLoading(true);
      try {
        const next = await loadWallet(identity);
        setWallet(next);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [identity, isLoggedIn],
  );

  useEffect(() => {
    void refresh(true);
    if (!isLoggedIn) return;
    const timer = window.setInterval(() => void refresh(false), 20_000);
    return () => window.clearInterval(timer);
  }, [isLoggedIn, refresh]);

  const icpBalance = Number(wallet?.balanceE8s ?? BigInt(0)) / 1e8;
  const depositAddress = wallet?.accountId ?? "";

  const copy = async (text: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      ghToast({ title: "Copied", description: label, type: "success" });
    } catch {
      ghToast({ title: "Copy failed", type: "error" });
    }
  };

  const submitTransfer = async () => {
    const n = Number.parseFloat(amount);
    if (!toPrincipal.trim()) {
      ghToast({ title: "Recipient principal required", type: "error" });
      return;
    }
    if (!Number.isFinite(n) || n <= 0) {
      ghToast({ title: "Enter a valid ICP amount", type: "error" });
      return;
    }
    if (n + 0.0001 > icpBalance) {
      ghToast({
        title: "Insufficient balance",
        description: `Available ${icpBalance.toFixed(4)} ICP (fee 0.0001 ICP)`,
        type: "error",
      });
      return;
    }
    setSending(true);
    try {
      const result = await withdrawPlayIcp(n, toPrincipal.trim(), identity);
      if (!result.ok) {
        ghToast({ title: "Transfer failed", description: result.err, type: "error" });
        return;
      }
      ghToast({
        title: "ICP sent",
        description: `${(n - 0.0001).toFixed(4)} ICP → ${shortAccount(toPrincipal.trim())}`,
        type: "success",
      });
      setTransferOpen(false);
      setToPrincipal("");
      setAmount("");
      await refresh(false);
    } finally {
      setSending(false);
    }
  };

  if (!isLoggedIn) {
    return (
      <VStack align="stretch" gap="phi4" pb="phi4">
        <GhSurface variant="glass" p="phi5">
          <VStack align="flex-start" gap="phi3" maxW="30rem">
            <GhBadge tone="brand">
              <Wallet size={11} /> Wallet
            </GhBadge>
            <Heading fontFamily="heading" fontSize="2xl" fontWeight="extrabold">
              Your wallet
            </Heading>
            <Text color="fg.muted" fontSize="sm" lineHeight="1.6">
              One ICP wallet for challenges, tournaments and the arcade. Connect
              with the same identity you use to play — there is no separate
              wallet to install.
            </Text>
            <GhButton
              variant="primary"
              onClick={() => void login()}
              leftIcon={<Wallet size={16} />}
            >
              Connect wallet
            </GhButton>
          </VStack>
        </GhSurface>
      </VStack>
    );
  }

  return (
    <VStack align="stretch" gap={{ base: "phi4", md: "phi5" }} pb="phi4">
      <Box
        position="relative"
        borderRadius="3xl"
        borderWidth="1px"
        borderColor="border.brand"
        overflow="hidden"
        boxShadow="glow"
      >
        <Box
          position="absolute"
          inset="0"
          bg="linear-gradient(125deg, rgba(163,255,61,0.18) 0%, rgba(13,11,26,0.94) 50%, rgba(139,92,246,0.12) 100%)"
        />
        <Box
          position="absolute"
          top="0"
          left="0"
          right="0"
          h="1.5"
          bg="linear-gradient(90deg, #a3ff3d, #8b5cf6)"
        />
        <Box position="relative" p={{ base: "phi4", md: "phi5" }}>
          <HStack justify="space-between" mb="phi3" flexWrap="wrap" gap="2">
            <HStack gap="2">
              <Box
                w="10"
                h="10"
                borderRadius="xl"
                bg="brand.muted"
                color="brand.fg"
                borderWidth="1px"
                borderColor="border.brand"
                display="flex"
                alignItems="center"
                justifyContent="center"
              >
                <Wallet size={18} />
              </Box>
              <Box>
                <Text
                  fontFamily="heading"
                  fontSize="2xs"
                  fontWeight="bold"
                  letterSpacing="0.14em"
                  textTransform="uppercase"
                  color="brand.fg"
                >
                  Wallet · ICP
                </Text>
                <Text fontSize="xs" color="fg.muted" truncate>
                  {profile?.username?.trim()
                    ? profile.username
                    : shortAccount(principal)}
                </Text>
              </Box>
            </HStack>
            <HStack gap="2">
              <GhBadge tone="live" pulse>
                Connected
              </GhBadge>
              <GhButton
                size="xs"
                variant="ghost"
                onClick={() => void refresh(true)}
                leftIcon={<RefreshCw size={13} />}
                disabled={loading}
              >
                Refresh
              </GhButton>
            </HStack>
          </HStack>

          <HStack align="baseline" gap="2" mb="phi1">
            {loading && !wallet ? (
              <Spinner size="md" color="brand.fg" />
            ) : (
              <Text
                fontFamily="heading"
                fontSize={{ base: "3xl", md: "4xl" }}
                fontWeight="extrabold"
                className="gh-text-volt"
                lineHeight="1"
                fontVariantNumeric="tabular-nums"
              >
                {icpBalance.toFixed(2)}
              </Text>
            )}
            <Text
              fontFamily="heading"
              fontWeight="bold"
              color="brand.fg"
              fontSize="lg"
            >
              ICP
            </Text>
          </HStack>
          <Text fontSize="sm" color="fg.muted" mb="phi2" maxW="30rem" lineHeight="1.5">
            Deposits go to the account below. The same balance funds challenges,
            tournament entries and arcade stakes.
          </Text>

          {depositAddress ? (
            <Flex
              align="center"
              gap="2"
              mb="phi3"
              pl="3"
              pr="1.5"
              py="1.5"
              borderRadius="xl"
              borderWidth="1px"
              borderColor="whiteAlpha.250"
              bg="blackAlpha.500"
              minW="0"
            >
              <Text
                fontFamily="mono"
                fontSize="2xs"
                color="fg.subtle"
                flex="1"
                minW="0"
                truncate
                title={depositAddress}
              >
                {depositAddress}
              </Text>
              <GhButton
                size="xs"
                variant="soft"
                flexShrink={0}
                leftIcon={<Copy size={13} />}
                onClick={() => copy(depositAddress, "Deposit account copied")}
                aria-label="Copy address"
              >
                <Box as="span" display={{ base: "none", sm: "inline" }}>
                  Copy address
                </Box>
                <Box as="span" display={{ base: "inline", sm: "none" }}>
                  Copy
                </Box>
              </GhButton>
            </Flex>
          ) : (
            <Text fontSize="xs" color="fg.subtle" mb="phi3">
              Loading your deposit account…
            </Text>
          )}

          {error ? (
            <Box mb="phi3">
              <GhAlert tone="error" title="Wallet read failed">
                {error}
              </GhAlert>
            </Box>
          ) : null}

          <SimpleGrid columns={2} gap="2" w="full" maxW={{ md: "26rem" }}>
            <GhButton
              w="full"
              minW="0"
              h="11"
              px={{ base: "2", sm: "4" }}
              fontSize={{ base: "xs", sm: "sm" }}
              whiteSpace="nowrap"
              variant="primary"
              leftIcon={<QrCode size={16} />}
              onClick={() => setDepositOpen(true)}
              disabled={!depositAddress}
            >
              Deposit ICP
            </GhButton>
            <GhButton
              w="full"
              minW="0"
              h="11"
              px={{ base: "2", sm: "4" }}
              fontSize={{ base: "xs", sm: "sm" }}
              whiteSpace="nowrap"
              variant="outline"
              leftIcon={<Send size={16} />}
              onClick={() => setTransferOpen((v) => !v)}
            >
              Send ICP
            </GhButton>
          </SimpleGrid>
        </Box>
      </Box>

      {transferOpen ? (
        <GhSurface variant="elevated" p="phi4" id="gh-wallet-transfer">
          <HStack justify="space-between" mb="phi3" flexWrap="wrap" gap="2">
            <HStack gap="2">
              <Send size={16} color="var(--gh-colors-brand-fg)" />
              <Text fontFamily="heading" fontWeight="extrabold" fontSize="sm">
                Send ICP
              </Text>
            </HStack>
            <GhButton size="sm" variant="ghost" onClick={() => setTransferOpen(false)}>
              Hide
            </GhButton>
          </HStack>
          <VStack align="stretch" gap="phi3">
            <Text fontSize="xs" color="fg.muted">
              Available <strong style={{ color: "var(--gh-colors-brand-fg)" }}>{icpBalance.toFixed(4)} ICP</strong>
              . The 0.0001 ICP ledger fee is paid from this balance.
            </Text>
            <GhField label="Recipient principal" required>
              <GhInput
                value={toPrincipal}
                onChange={(e) => setToPrincipal(e.target.value)}
                placeholder="aaaaa-aa…"
                fontFamily="mono"
                fontSize="sm"
              />
            </GhField>
            <GhField label="Amount (ICP)" required>
              <GhInput
                type="number"
                min="0"
                step="0.0001"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                tone="brand"
                maxW="12rem"
              />
            </GhField>
            <HStack gap="phi2">
              <GhButton
                variant="primary"
                leftIcon={<ArrowUpRight size={16} />}
                onClick={() => void submitTransfer()}
                disabled={sending}
              >
                {sending ? "Sending…" : "Send ICP"}
              </GhButton>
              <GhButton variant="ghost" onClick={() => setTransferOpen(false)}>
                Cancel
              </GhButton>
            </HStack>
          </VStack>
        </GhSurface>
      ) : null}

      <Box>
        <HStack justify="space-between" mb="phi2" flexWrap="wrap" gap="2">
          <Text
            fontFamily="heading"
            fontSize="2xs"
            fontWeight="bold"
            letterSpacing="0.14em"
            textTransform="uppercase"
            color="fg.subtle"
          >
            Recent account activity
          </Text>
          <Text fontSize="2xs" color="fg.subtle">
            last {wallet?.activity.length ?? 0} on-chain events
          </Text>
        </HStack>
        <VStack align="stretch" gap="phi2">
          {wallet?.activity.length ? (
            wallet.activity.map((tx, index) => (
              <GhSurface key={`${tx.at}-${index}`} variant="glass" p="phi3">
                <Flex justify="space-between" align="center" gap="phi2">
                  <HStack gap="phi2" minW="0">
                    <Box
                      w="9"
                      h="9"
                      borderRadius="lg"
                      bg="blackAlpha.400"
                      color="fg.muted"
                      display="flex"
                      alignItems="center"
                      justifyContent="center"
                      flexShrink={0}
                    >
                      <ArrowDownLeft size={16} />
                    </Box>
                    <Box minW="0">
                      <Text
                        fontFamily="heading"
                        fontWeight="bold"
                        fontSize="sm"
                        lineClamp={2}
                      >
                        {tx.text}
                      </Text>
                      <Text fontSize="2xs" color="fg.subtle">
                        {formatWhen(tx.at)}
                      </Text>
                    </Box>
                  </HStack>
                </Flex>
              </GhSurface>
            ))
          ) : (
            <GhSurface variant="glass" p="phi4">
              <Text fontSize="sm" color="fg.muted">
                No wallet activity recorded yet. Deposits and game settlements
                appear here as the canister logs them.
              </Text>
            </GhSurface>
          )}
        </VStack>
      </Box>

      <GhAlert tone="attr" title="Attribute tokens">
        Attribute token balances are not indexed in this wallet build yet. The
        live balance above is your ICP wallet only. Do not send attribute
        tokens to this ICP address.
      </GhAlert>

      <GhModal
        open={depositOpen}
        onOpenChange={setDepositOpen}
        title="Deposit ICP"
        description="Send ICP to this address. It credits your Gamerholic wallet."
        tone="brand"
        size="md"
        footer={
          <GhButton variant="primary" onClick={() => setDepositOpen(false)}>
            Done
          </GhButton>
        }
      >
        <VStack align="stretch" gap="phi3">
          {depositAddress ? (
            <Box
              mx="auto"
              p="phi3"
              borderRadius="2xl"
              borderWidth="1px"
              borderColor="border.brand"
              bg="white"
              boxShadow="glow"
            >
              <QRCodeSVG
                value={depositAddress}
                size={200}
                level="M"
                includeMargin
                bgColor="#ffffff"
                fgColor="#0d0b1a"
              />
            </Box>
          ) : null}

          <Box
            p="phi3"
            borderRadius="xl"
            borderWidth="1px"
            borderColor="border.default"
            bg="blackAlpha.400"
          >
            <Text
              fontSize="2xs"
              color="fg.subtle"
              fontFamily="heading"
              letterSpacing="0.1em"
              textTransform="uppercase"
              mb="1"
            >
              Deposit address
            </Text>
            <Text
              fontFamily="mono"
              fontSize="xs"
              color="fg.default"
              wordBreak="break-all"
              lineHeight="1.5"
            >
              {depositAddress || "Loading…"}
            </Text>
            <HStack gap="2" mt="phi2">
              <GhButton
                size="sm"
                variant="soft"
                leftIcon={<Copy size={14} />}
                onClick={() => copy(depositAddress, "Deposit account copied")}
                disabled={!depositAddress}
              >
                Copy address
              </GhButton>
            </HStack>
          </Box>

          {wallet ? (
            <Box
              p="phi3"
              borderRadius="xl"
              borderWidth="1px"
              borderColor="border.default"
              bg="blackAlpha.300"
            >
              <Text fontSize="2xs" color="fg.subtle">
                Canister
              </Text>
              <Text fontFamily="mono" fontSize="2xs" wordBreak="break-all" mb="2">
                {wallet.owner}
              </Text>
              <Text fontSize="2xs" color="fg.subtle">
                Wallet key
              </Text>
              <Text fontFamily="mono" fontSize="2xs" wordBreak="break-all">
                {Array.from(wallet.subaccount, (b) => b.toString(16).padStart(2, "0")).join("")}
              </Text>
            </Box>
          ) : null}

          <HStack gap="2" color="fg.muted" fontSize="xs" align="flex-start">
            <Shield size={14} style={{ flexShrink: 0, marginTop: 2 }} />
            <Text>
              Send only ICP to this address. Deposits credit your Gamerholic wallet.
            </Text>
          </HStack>
        </VStack>
      </GhModal>
    </VStack>
  );
}
