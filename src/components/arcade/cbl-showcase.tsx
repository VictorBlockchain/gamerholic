"use client";

/**
 * Crypto Ballers League showcase.
 *
 * One component for both surfaces so the copy and links never drift:
 * - `home`      full-width spotlight above the home "Deep dive" section
 * - `dashboard` compact card for the signed-in dashboard
 */

import Link from "next/link";
import { Box, Flex, Heading, HStack, Text, VStack } from "@chakra-ui/react";
import { ArrowRight, CheckCircle2, Joystick, Swords, Trophy } from "lucide-react";
import { GhBadge, GhButton, GhSurface } from "@/components/ui";
import { GameScene } from "@/components/home/game-art";

const POINTS = [
  "5-minute Arcade Run vs the CPU",
  "Heads Up duels and 4/8-player Tournys",
  "Your XFT ballers — shooting, speed, defense on court",
] as const;

export function CblShowcase({ variant = "home" }: { variant?: "home" | "dashboard" }) {
  if (variant === "dashboard") {
    return (
      <GhSurface
        variant="elevated"
        p="phi3"
        borderColor="live.solid"
        boxShadow="glow-live"
      >
        <Flex gap="phi3" align="center" wrap={{ base: "wrap", md: "nowrap" }}>
          <Box
            w="10"
            h="10"
            borderRadius="xl"
            bg="live.muted"
            borderWidth="1px"
            borderColor="live.solid"
            color="live.fg"
            display="flex"
            alignItems="center"
            justifyContent="center"
            flexShrink={0}
          >
            <Joystick size={18} strokeWidth={2} />
          </Box>
          <Box minW="0" flex="1">
            <HStack gap="2" flexWrap="wrap">
              <Text
                fontFamily="heading"
                fontWeight="extrabold"
                fontSize="sm"
                letterSpacing="0.02em"
              >
                Crypto Ballers League
              </Text>
              <GhBadge tone="live" pulse>
                Live
              </GhBadge>
            </HStack>
            <Text fontSize="xs" color="fg.muted" mt="1" lineHeight="1.45">
              Insert $0.25 in ICP, pick two XFT ballers, and run the court —
              Arcade Run vs the CPU, Heads Up from a challenge, or a full Tourny.
              The top ten you don't beat split the pot.
            </Text>
          </Box>
          <HStack gap="2" flexWrap="wrap" w={{ base: "100%", md: "auto" }}>
            <Link href="/arcade/cbl/">
              <GhButton size="sm" variant="primary" rightIcon={<ArrowRight size={14} />}>
                Play CBL
              </GhButton>
            </Link>
            <Link href="/arcade">
              <GhButton size="sm" variant="ghost">
                Arcade
              </GhButton>
            </Link>
          </HStack>
        </Flex>
      </GhSurface>
    );
  }

  return (
    <GhSurface
      variant="glass"
      borderRadius={{ base: "2xl", md: "3xl" }}
      p={{ base: "phi4", md: "phi5" }}
      borderColor="live.solid"
      boxShadow="glow-live"
      position="relative"
      overflow="hidden"
    >
      <Box
        position="absolute"
        inset="0"
        pointerEvents="none"
        backgroundImage="
          radial-gradient(ellipse 45% 70% at 0% 0%, rgba(163,255,61,0.14), transparent 60%),
          radial-gradient(ellipse 45% 60% at 100% 100%, rgba(139,92,246,0.16), transparent 55%)
        "
      />
      <Flex
        position="relative"
        direction={{ base: "column", lg: "row" }}
        gap={{ base: "phi3", lg: "phi5" }}
        align={{ base: "stretch", lg: "center" }}
      >
        <VStack align="stretch" gap="phi2" flex="1" minW="0">
          <HStack gap="2" flexWrap="wrap">
            <GhBadge tone="live" pulse>
              Play now
            </GhBadge>
            <GhBadge tone="brand">In the Arcade</GhBadge>
          </HStack>
          <Box>
            <Text
              fontFamily="heading"
              fontSize="2xs"
              fontWeight="bold"
              letterSpacing="0.2em"
              textTransform="uppercase"
              color="live.fg"
              mb="phi1"
            >
              Crypto Ballers League
            </Text>
            <Heading
              as="h2"
              fontFamily="heading"
              fontSize={{ base: "xl", md: "2xl" }}
              fontWeight="extrabold"
              letterSpacing="0.02em"
              lineHeight="1.1"
            >
              Your ballers. Your attributes. Your board.
            </Heading>
          </Box>
          <Text fontSize="sm" color="fg.muted" lineHeight="1.6" maxW="60ch">
            A five-minute basketball cabinet built for stakes: run the CPU for a
            board spot, take a Heads Up duel from a platform challenge, or play a
            four- or eight-player Tourny. Lineups are your XFT ballers — a low
            shooting attribute clanks open looks, a low speed burst barely moves.
          </Text>
          <VStack align="stretch" gap="1.5" pt="phi1">
            {POINTS.map((point) => (
              <HStack key={point} gap="2" align="flex-start">
                <Box color="live.fg" mt="0.5" flexShrink={0}>
                  <CheckCircle2 size={14} />
                </Box>
                <Text fontSize="xs" color="fg.default">
                  {point}
                </Text>
              </HStack>
            ))}
          </VStack>
          <HStack gap="2" pt="phi2" flexWrap="wrap">
            <Link href="/arcade/cbl/">
              <GhButton variant="primary" rightIcon={<ArrowRight size={14} />}>
                Play Crypto Ballers League
              </GhButton>
            </Link>
            <Link href="/arcade">
              <GhButton variant="soft" leftIcon={<Joystick size={14} />}>
                Browse the Arcade
              </GhButton>
            </Link>
          </HStack>
          <HStack gap="2" flexWrap="wrap" pt="phi1">
            <GhBadge tone="prize">$0.25 ICP insert</GhBadge>
            <GhBadge tone="attr">Top-10 payout</GhBadge>
            <GhBadge tone="muted">Demo mode without a collection</GhBadge>
          </HStack>
        </VStack>

        <Box
          w={{ base: "100%", lg: "380px" }}
          flexShrink={0}
          display="grid"
          gridTemplateColumns="1fr 1fr"
          gap="2"
        >
          {[
            { scene: "arcade" as const, label: "Arcade Run", icon: Trophy },
            { scene: "headsUp" as const, label: "Heads Up", icon: Swords },
          ].map(({ scene, label, icon: Icon }) => (
            <Box
              key={label}
              position="relative"
              aspectRatio="4/5"
              borderRadius="xl"
              overflow="hidden"
              borderWidth="1px"
              borderColor="border.default"
            >
              <GameScene scene={scene} />
              <Box
                position="absolute"
                inset="0"
                bg="linear-gradient(180deg, transparent 45%, rgba(7,9,13,0.92) 100%)"
              />
              <HStack
                position="absolute"
                bottom="2"
                left="2"
                right="2"
                gap="1.5"
                color="white"
              >
                <Icon size={13} />
                <Text fontFamily="heading" fontWeight="bold" fontSize="xs">
                  {label}
                </Text>
              </HStack>
            </Box>
          ))}
        </Box>
      </Flex>
    </GhSurface>
  );
}
