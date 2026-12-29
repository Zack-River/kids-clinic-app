-- "Closed" becomes three states that say why. Beds that were closed count as under repair.
ALTER TABLE `beds` MODIFY `state` ENUM('READY', 'CLEANING', 'CLOSED', 'REPAIR', 'BROKEN', 'REMOVED') NOT NULL DEFAULT 'READY';
UPDATE `beds` SET `state` = 'REPAIR' WHERE `state` = 'CLOSED';
ALTER TABLE `beds` MODIFY `state` ENUM('READY', 'CLEANING', 'REPAIR', 'BROKEN', 'REMOVED') NOT NULL DEFAULT 'READY';
