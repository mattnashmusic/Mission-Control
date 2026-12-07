-- Phase 2: data foundation. New tables only; no existing table or column changes.

CREATE TABLE "Tour" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'upcoming',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "plannedAdBudget" DOUBLE PRECISION,
    "blendedCptTarget" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Tour_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Tour_slug_key" ON "Tour"("slug");

CREATE TABLE "TourShow" (
    "id" TEXT NOT NULL,
    "tourId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "capacity" INTEGER,
    "ticketPrice" DOUBLE PRECISION,
    "ticketing" TEXT NOT NULL,
    "legacyShowId" TEXT,
    "ticketingEventId" TEXT,
    "eventbriteEventId" TEXT,
    "bridgePageSlug" TEXT,
    "venueHire" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "production" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "travel" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TourShow_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TourShow_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TourShow_slug_key" ON "TourShow"("slug");
CREATE UNIQUE INDEX "TourShow_legacyShowId_key" ON "TourShow"("legacyShowId");
CREATE UNIQUE INDEX "TourShow_ticketingEventId_key" ON "TourShow"("ticketingEventId");
CREATE INDEX "TourShow_tourId_date_idx" ON "TourShow"("tourId", "date");

CREATE TABLE "ShowDailySales" (
    "id" TEXT NOT NULL,
    "showId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "tickets" INTEGER NOT NULL,
    "revenue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShowDailySales_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ShowDailySales_showId_fkey" FOREIGN KEY ("showId") REFERENCES "TourShow"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ShowDailySales_showId_date_source_key" ON "ShowDailySales"("showId", "date", "source");

CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "tourId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'live',
    "startDate" DATE,
    "endDate" DATE,
    "resultRule" JSONB,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Campaign_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Campaign_slug_key" ON "Campaign"("slug");
CREATE INDEX "Campaign_tourId_idx" ON "Campaign"("tourId");

CREATE TABLE "CampaignAdSet" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "adSetId" TEXT NOT NULL,
    "label" TEXT,
    "showId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CampaignAdSet_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CampaignAdSet_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CampaignAdSet_showId_fkey" FOREIGN KEY ("showId") REFERENCES "TourShow"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CampaignAdSet_campaignId_adSetId_key" ON "CampaignAdSet"("campaignId", "adSetId");
CREATE INDEX "CampaignAdSet_adSetId_idx" ON "CampaignAdSet"("adSetId");

CREATE TABLE "CampaignPage" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "section" TEXT,
    "pageSlug" TEXT NOT NULL,
    "source" TEXT,
    "showId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CampaignPage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CampaignPage_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CampaignPage_showId_fkey" FOREIGN KEY ("showId") REFERENCES "TourShow"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CampaignPage_campaignId_pageSlug_key" ON "CampaignPage"("campaignId", "pageSlug");

CREATE TABLE "MetaAdSetDaily" (
    "adSetId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "campaignId" TEXT,
    "adSetName" TEXT,
    "spend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "linkClicks" INTEGER NOT NULL DEFAULT 0,
    "dailyBudget" DOUBLE PRECISION,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MetaAdSetDaily_pkey" PRIMARY KEY ("adSetId", "date")
);
CREATE INDEX "MetaAdSetDaily_date_idx" ON "MetaAdSetDaily"("date");

CREATE TABLE "Fan" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "city" TEXT,
    "country" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Fan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Fan_email_key" ON "Fan"("email");

CREATE TABLE "FanActivity" (
    "id" TEXT NOT NULL,
    "fanId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "campaignId" TEXT,
    "showId" TEXT,
    "value" DOUBLE PRECISION,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FanActivity_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FanActivity_fanId_fkey" FOREIGN KEY ("fanId") REFERENCES "Fan"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "FanActivity_source_sourceId_type_key" ON "FanActivity"("source", "sourceId", "type");
CREATE INDEX "FanActivity_fanId_occurredAt_idx" ON "FanActivity"("fanId", "occurredAt");
CREATE INDEX "FanActivity_type_occurredAt_idx" ON "FanActivity"("type", "occurredAt");

CREATE TABLE "RawRecord" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RawRecord_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RawRecord_source_externalId_key" ON "RawRecord"("source", "externalId");

CREATE TABLE "SyncState" (
    "key" TEXT NOT NULL,
    "lastRunAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "status" TEXT,
    "message" TEXT,
    CONSTRAINT "SyncState_pkey" PRIMARY KEY ("key")
);

-- Same as every other table: no public (anon) access; only the app's database role reads and writes.
ALTER TABLE "Tour" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TourShow" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ShowDailySales" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Campaign" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CampaignAdSet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CampaignPage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MetaAdSetDaily" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Fan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FanActivity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RawRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SyncState" ENABLE ROW LEVEL SECURITY;
