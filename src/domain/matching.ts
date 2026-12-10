/**
 * Explainable, deterministic matching for reciprocal student skill swaps.
 *
 * A match requires four active listings: each student must offer something the
 * other requests. All four listings must share at least one normalized
 * availability slot and at least one compatible delivery mode.
 */

export type ListingKind = "offer" | "request";
export type ListingStatus = "active" | "paused";
export type DeliveryMode = "remote" | "in_person" | "either";

export interface SkillListing {
  id: string;
  ownerId: string;
  kind: ListingKind;
  title: string;
  category: string;
  tags: readonly string[];
  availabilitySlots: readonly string[];
  deliveryMode: DeliveryMode;
  status: ListingStatus;
}

export interface ReciprocalMatch {
  studentAId: string;
  studentBId: string;
  studentAOffer: SkillListing;
  studentARequest: SkillListing;
  studentBOffer: SkillListing;
  studentBRequest: SkillListing;
  availabilityOverlap: readonly string[];
  compatibleDeliveryModes: readonly Exclude<DeliveryMode, "either">[];
  reasons: readonly string[];
  rankSignals: {
    matchedTagCount: number;
    exactCategoryMatches: number;
    commonAvailabilityCount: number;
    commonDeliveryModeCount: number;
  };
}

interface SkillFit {
  matchedTags: readonly string[];
  exactCategoryMatch: boolean;
}

const normalize = (value: string): string => value.trim().toLocaleLowerCase();

const valuesForMode = (mode: DeliveryMode): readonly ("remote" | "in_person")[] =>
  mode === "either" ? ["remote", "in_person"] : [mode];

const intersect = (lists: readonly (readonly string[])[]): string[] => {
  if (lists.length === 0) return [];
  const [first, ...rest] = lists;
  return [...new Set(first.map(normalize))]
    .filter((value) => rest.every((list) => list.some((item) => normalize(item) === value)))
    .sort((a, b) => a.localeCompare(b));
};

const skillFit = (offer: SkillListing, request: SkillListing): SkillFit | null => {
  const offerTags = new Set(offer.tags.map(normalize).filter(Boolean));
  const matchedTags = [...new Set(request.tags.map(normalize).filter((tag) => offerTags.has(tag)))]
    .sort((a, b) => a.localeCompare(b));
  const offerCategory = normalize(offer.category);
  const requestCategory = normalize(request.category);
  const exactCategoryMatch = offerCategory.length > 0 && offerCategory === requestCategory;

  if (!exactCategoryMatch && matchedTags.length === 0) return null;
  return { matchedTags, exactCategoryMatch };
};

const compatibleModes = (
  listings: readonly SkillListing[],
): ("remote" | "in_person")[] => {
  const choices = listings.map((listing) => valuesForMode(listing.deliveryMode));
  return (["remote", "in_person"] as const)
    .filter((mode) => choices.every((available) => available.includes(mode)));
};

const compareStrings = (a: string, b: string): number => a.localeCompare(b);

const buildReasons = (
  proposerOffer: SkillListing,
  recipientRequest: SkillListing,
  recipientOffer: SkillListing,
  proposerRequest: SkillListing,
  availability: readonly string[],
  modes: readonly ("remote" | "in_person")[],
  firstFit: SkillFit,
  secondFit: SkillFit,
): string[] => {
  const reasons = [
    `Your “${proposerOffer.title}” offer matches their “${recipientRequest.title}” request.`,
    `Their “${recipientOffer.title}” offer matches your “${proposerRequest.title}” request.`,
  ];

  if (firstFit.exactCategoryMatch) {
    reasons.push(`The first skill pair shares the category “${proposerOffer.category}”.`);
  } else {
    reasons.push(`The first skill pair shares tags: ${firstFit.matchedTags.join(", ")}.`);
  }
  if (secondFit.exactCategoryMatch) {
    reasons.push(`The second skill pair shares the category “${recipientOffer.category}”.`);
  } else {
    reasons.push(`The second skill pair shares tags: ${secondFit.matchedTags.join(", ")}.`);
  }
  reasons.push(`You share availability: ${availability.join(", ")}.`);
  reasons.push(`You can meet by ${modes.join(" or ")}.`);
  return reasons;
};

/**
 * Generate reciprocal suggestions from active listings.
 *
 * Availability slot values should be normalized identifiers shared by both
 * users (for example "weekday-evening"). The function does not infer student
 * verification; callers must enforce eligibility separately.
 */
export function findReciprocalMatches(
  listings: readonly SkillListing[],
): ReciprocalMatch[] {
  const activeListings = listings.filter((listing) => listing.status === "active");
  const ownerIds = [...new Set(activeListings.map((listing) => listing.ownerId))]
    .sort(compareStrings);
  const matches: ReciprocalMatch[] = [];

  for (let leftIndex = 0; leftIndex < ownerIds.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < ownerIds.length; rightIndex += 1) {
      const proposerId = ownerIds[leftIndex];
      const recipientId = ownerIds[rightIndex];
      const proposerListings = activeListings.filter((listing) => listing.ownerId === proposerId);
      const recipientListings = activeListings.filter((listing) => listing.ownerId === recipientId);

      const proposerOffers = proposerListings.filter((listing) => listing.kind === "offer");
      const proposerRequests = proposerListings.filter((listing) => listing.kind === "request");
      const recipientOffers = recipientListings.filter((listing) => listing.kind === "offer");
      const recipientRequests = recipientListings.filter((listing) => listing.kind === "request");

      for (const proposerOffer of proposerOffers) {
        for (const proposerRequest of proposerRequests) {
          for (const recipientOffer of recipientOffers) {
            for (const recipientRequest of recipientRequests) {
              const firstFit = skillFit(proposerOffer, recipientRequest);
              if (!firstFit) continue;

              const secondFit = skillFit(recipientOffer, proposerRequest);
              if (!secondFit) continue;

              const availabilityOverlap = intersect([
                proposerOffer.availabilitySlots,
                proposerRequest.availabilitySlots,
                recipientOffer.availabilitySlots,
                recipientRequest.availabilitySlots,
              ]);
              if (availabilityOverlap.length === 0) continue;

              const modes = compatibleModes([
                proposerOffer,
                proposerRequest,
                recipientOffer,
                recipientRequest,
              ]);
              if (modes.length === 0) continue;

              const matchedTagCount =
                firstFit.matchedTags.length + secondFit.matchedTags.length;
              const exactCategoryMatches =
                Number(firstFit.exactCategoryMatch) + Number(secondFit.exactCategoryMatch);

              matches.push({
                studentAId: proposerId,
                studentBId: recipientId,
                studentAOffer: proposerOffer,
                studentARequest: proposerRequest,
                studentBOffer: recipientOffer,
                studentBRequest: recipientRequest,
                availabilityOverlap,
                compatibleDeliveryModes: modes,
                reasons: buildReasons(
                  proposerOffer,
                  recipientRequest,
                  recipientOffer,
                  proposerRequest,
                  availabilityOverlap,
                  modes,
                  firstFit,
                  secondFit,
                ),
                rankSignals: {
                  matchedTagCount,
                  exactCategoryMatches,
                  commonAvailabilityCount: availabilityOverlap.length,
                  commonDeliveryModeCount: modes.length,
                },
              });
            }
          }
        }
      }
    }
  }

  return matches.sort((a, b) =>
    b.rankSignals.matchedTagCount - a.rankSignals.matchedTagCount ||
    b.rankSignals.exactCategoryMatches - a.rankSignals.exactCategoryMatches ||
    b.rankSignals.commonAvailabilityCount - a.rankSignals.commonAvailabilityCount ||
    b.rankSignals.commonDeliveryModeCount - a.rankSignals.commonDeliveryModeCount ||
    compareStrings(a.studentAOffer.id, b.studentAOffer.id) ||
    compareStrings(a.studentARequest.id, b.studentARequest.id) ||
    compareStrings(a.studentBOffer.id, b.studentBOffer.id) ||
    compareStrings(a.studentBRequest.id, b.studentBRequest.id)
  );
}
