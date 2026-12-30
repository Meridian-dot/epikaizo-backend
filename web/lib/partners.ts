// web/lib/partners.ts
// Third-party services shown on the Developer page.
// "live" = the system really uses it today. "planned" = PLACEHOLDER: a hospitality service with an
// API we could connect later. Edit this list when a connection is added or dropped.
export type Partner = { name: string; what: string; status: "live" | "planned" };

export const PARTNERS: Partner[] = [
  { name: "Cloudinary", what: "Photo storage", status: "live" },
  { name: "Brevo", what: "Booking emails", status: "live" },
  { name: "Render", what: "API hosting", status: "live" },
  { name: "Booking.com", what: "Room listings", status: "planned" },
  { name: "Airbnb", what: "Room listings", status: "planned" },
  { name: "Expedia", what: "Room listings", status: "planned" },
  { name: "Tripadvisor", what: "Reviews", status: "planned" },
  { name: "Google Hotels", what: "Search listing", status: "planned" },
  { name: "WhatsApp Business", what: "Guest messages", status: "planned" },
];
