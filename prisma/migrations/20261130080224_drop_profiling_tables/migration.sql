/*
  Warnings:

  - You are about to drop the `server_metric` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `slow_query` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `web_vital` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "slow_query" DROP CONSTRAINT "slow_query_request_id_fkey";

-- DropTable
DROP TABLE "server_metric";

-- DropTable
DROP TABLE "slow_query";

-- DropTable
DROP TABLE "web_vital";
