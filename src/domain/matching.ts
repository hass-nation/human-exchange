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

const normalize = (value: string): string => value.trim().toLowerCase();

const valuesForMode = (mode: DeliveryMode): readonly ("remote" | "in_person")[] =>
  mode === "either" ? ["remote", "in_person"] : [mode];

const intersect = (lists: readonly (readonly string[])[]): string[] => {
  if (lists.length === 0) return [];
  const [first, ...rest] = lists;
  return [...new Set(first.map(normalize))]
    .filter((value) => rest.every((list) => list.some((item) => normalize(item) === value)))
    .sort(compareStrings);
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

const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const buildReasons = (
  studentAOffer: SkillListing,
  studentBRequest: SkillListing,
  studentBOffer: SkillListing,
  studentARequest: SkillListing,
  availability: readonly string[],
  modes: readonly ("remote" | "in_person")[],
  firstFit: SkillFit,
  secondFit: SkillFit,
): string[] => {
  const reasons = [
    `Student A offers “${studentAOffer.title}”, which matches Student B’s request for “${studentBRequest.title}”.`,
    `Student B offers “${studentBOffer.title}”, which matches Student A’s request for “${studentARequest.title}”.`,
  ];

  if (firstFit.exactCategoryMatch) {
    reasons.push(`The first skill pair shares the category “${studentAOffer.category}”.`);
  } else {
    reasons.push(`The first skill pair shares tags: ${firstFit.matchedTags.join(", ")}.`);
  }
  if (secondFit.exactCategoryMatch) {
    reasons.push(`The second skill pair shares the category “${studentBOffer.category}”.`);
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
      const studentAId = ownerIds[leftIndex];
      const studentBId = ownerIds[rightIndex];
      const proposerListings = activeListings.filter((listing) => listing.ownerId === studentAId);
      const recipientListings = activeListings.filter((listing) => listing.ownerId === studentBId);

      const studentAOffers = proposerListings.filter((listing) => listing.kind === "offer");
      const studentARequests = proposerListings.filter((listing) => listing.kind === "request");
      const studentBOffers = recipientListings.filter((listing) => listing.kind === "offer");
      const studentBRequests = recipientListings.filter((listing) => listing.kind === "request");

      for (const studentAOffer of studentAOffers) {
        for (const studentARequest of studentARequests) {
          for (const studentBOffer of studentBOffers) {
            for (const studentBRequest of studentBRequests) {
              const firstFit = skillFit(studentAOffer, studentBRequest);
              if (!firstFit) continue;

              const secondFit = skillFit(studentBOffer, studentARequest);
              if (!secondFit) continue;

              const availabilityOverlap = intersect([
                studentAOffer.availabilitySlots,
                studentARequest.availabilitySlots,
                studentBOffer.availabilitySlots,
                studentBRequest.availabilitySlots,
              ]);
              if (availabilityOverlap.length === 0) continue;

              const modes = compatibleModes([
                studentAOffer,
                studentARequest,
                studentBOffer,
                studentBRequest,
              ]);
              if (modes.length === 0) continue;

              const matchedTagCount =
                firstFit.matchedTags.length + secondFit.matchedTags.length;
              const exactCategoryMatches =
                Number(firstFit.exactCategoryMatch) + Number(secondFit.exactCategoryMatch);

              matches.push({
                studentAId,
                studentBId,
                studentAOffer,
                studentARequest,
                studentBOffer,
                studentBRequest,
                availabilityOverlap,
                compatibleDeliveryModes: modes,
                reasons: buildReasons(
                  studentAOffer,
                  studentBRequest,
                  studentBOffer,
                  studentARequest,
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
