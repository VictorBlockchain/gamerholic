"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Box, HStack, Text, VStack } from "@chakra-ui/react";

export function LegalDoc({
  kicker,
  title,
  updated,
  lede,
  children,
}: {
  kicker: string;
  title: string;
  updated: string;
  lede: string;
  children: ReactNode;
}) {
  return (
    <VStack
      align="stretch"
      gap={{ base: 6, sm: 8 }}
      maxW="46rem"
      mx="auto"
      w="100%"
      px={{ base: "phi3", md: "phi4" }}
      pb={{ base: "6rem", md: "phi6" }}
      pt={{ base: "phi4", md: "phi5" }}
    >
      <Box>
        <Text
          fontSize="2xs"
          fontFamily="heading"
          fontWeight="bold"
          letterSpacing="0.14em"
          textTransform="uppercase"
          color="brand.fg"
          mb="2"
        >
          {kicker}
        </Text>
        <Text
          as="h1"
          fontFamily="heading"
          fontSize={{ base: "2xl", sm: "3xl" }}
          fontWeight="semibold"
          letterSpacing="tight"
          color="fg.default"
        >
          {title}
        </Text>
        <Text mt="2" fontSize="sm" color="fg.subtle">
          Effective {updated} · gamerholic.fun
        </Text>
        <Text
          mt="3"
          fontSize={{ base: "sm", sm: "md" }}
          color="fg.muted"
          lineHeight="1.65"
        >
          {lede}
        </Text>
        <HStack gap="4" mt="4" flexWrap="wrap">
          <Link href="/terms">
            <Text
              fontFamily="heading"
              fontSize="sm"
              fontWeight="bold"
              color="brand.fg"
            >
              User agreement
            </Text>
          </Link>
          <Link href="/privacy">
            <Text
              fontFamily="heading"
              fontSize="sm"
              fontWeight="bold"
              color="brand.fg"
            >
              Privacy
            </Text>
          </Link>
          <Link href="/security">
            <Text
              fontFamily="heading"
              fontSize="sm"
              fontWeight="bold"
              color="fg.muted"
            >
              Security tips
            </Text>
          </Link>
        </HStack>
      </Box>
      <VStack align="stretch" gap="7">
        {children}
      </VStack>
    </VStack>
  );
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <Box as="section" id={id} scrollMarginTop="6rem">
      <Text
        as="h2"
        fontFamily="heading"
        fontSize={{ base: "lg", sm: "xl" }}
        fontWeight="semibold"
        color="fg.default"
        mb="2"
      >
        {title}
      </Text>
      <VStack align="stretch" gap="3">
        {children}
      </VStack>
    </Box>
  );
}

export function P({ children }: { children: ReactNode }) {
  return (
    <Text fontSize="sm" color="fg.muted" lineHeight="1.7">
      {children}
    </Text>
  );
}
