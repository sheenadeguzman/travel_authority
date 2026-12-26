-- Foreign Travel Authority Process Flow System
-- Database schema for XAMPP (MySQL / MariaDB)
-- Import this file via phpMyAdmin (http://localhost/phpmyadmin)

CREATE DATABASE IF NOT EXISTS `travel_authority`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `travel_authority`;

-- Users (roles: admin, staff, csdb)
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(120) NOT NULL,
  `username` VARCHAR(60) NOT NULL UNIQUE,
  `email` VARCHAR(150) NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('admin', 'staff', 'csdb', 'acad_council', 'ias', 'bot') NOT NULL DEFAULT 'staff',
  `office` VARCHAR(100) NOT NULL DEFAULT 'IRO',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `must_change_password` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB;

-- Editable Requirements Checklist (Admin managed)
CREATE TABLE IF NOT EXISTS `requirement_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `item_key` VARCHAR(64) NOT NULL UNIQUE,
  `group_id` VARCHAR(40) NOT NULL DEFAULT 'general',
  `group_title` VARCHAR(180) NOT NULL,
  `code` VARCHAR(16) NOT NULL DEFAULT '',
  `label` VARCHAR(255) NOT NULL,
  `description` VARCHAR(255) NULL,
  `link_url` VARCHAR(255) NULL,
  `is_required` TINYINT(1) NOT NULL DEFAULT 1,
  `is_indented` TINYINT(1) NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB;

-- Foreign Travel Applications
CREATE TABLE IF NOT EXISTS `applications` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tracking_code` VARCHAR(32) NOT NULL UNIQUE,
  `applicant_name` VARCHAR(150) NOT NULL,
  `applicant_email` VARCHAR(150) NULL,
  `department` VARCHAR(150) NOT NULL,
  `position` VARCHAR(120) NULL,
  `destination` VARCHAR(200) NOT NULL,
  `purpose` TEXT NOT NULL,
  `event_title` VARCHAR(255) NULL,
  `start_date` DATE NOT NULL,
  `end_date` DATE NOT NULL,
  `estimated_budget` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `funding_source` VARCHAR(150) NULL,
  `current_stage` ENUM(
    'applicant',
    'loi',
    'csdb',
    'ielo',
    'parallel_review',
    'bot',
    'purchasing',
    'ched',
    'completed'
  ) NOT NULL DEFAULT 'applicant',
  `overall_status` ENUM(
    'in_progress',
    'for_requirements',
    'for_verification',
    'ready_to_forward',
    'for_revision',
    'disapproved',
    'completed'
  ) NOT NULL DEFAULT 'in_progress',
  `csdb_status` ENUM('pending', 'approved', 'returned', 'disapproved') NOT NULL DEFAULT 'pending',
  `requirements_requested_at` DATETIME NULL,
  `requirements_forwarded_at` DATETIME NULL,
  `acad_council_status` ENUM('not_sent', 'pending', 'approved', 'returned', 'disapproved') NOT NULL DEFAULT 'not_sent',
  `acad_council_remarks` TEXT NULL,
  `acad_forwarded_at` DATETIME NULL,
  `acad_reference_no` VARCHAR(100) NULL,
  `acad_council_updated_at` DATETIME NULL,
  `ias_status` ENUM('not_sent', 'pending', 'approved', 'returned', 'disapproved') NOT NULL DEFAULT 'not_sent',
  `ias_remarks` TEXT NULL,
  `ias_forwarded_at` DATETIME NULL,
  `ias_reference_no` VARCHAR(100) NULL,
  `ias_updated_at` DATETIME NULL,
  `bot_status` ENUM('pending', 'approved', 'returned', 'disapproved') NOT NULL DEFAULT 'pending',
  `purchasing_status` ENUM('pending', 'in_progress', 'completed') NOT NULL DEFAULT 'pending',
  `ched_status` ENUM('pending', 'submitted', 'approved', 'disapproved') NOT NULL DEFAULT 'pending',
  `ched_reference_no` VARCHAR(100) NULL,
  `post_travel_status` ENUM('not_due', 'pending', 'submitted', 'cleared') NOT NULL DEFAULT 'not_due',
  `post_travel_notes` TEXT NULL,
  `letter_received_at` DATETIME NULL,
  `letter_approved_at` DATETIME NULL,
  `stage_entered_at` DATETIME NULL,
  `created_by` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_stage` (`current_stage`),
  INDEX `idx_status` (`overall_status`),
  CONSTRAINT `fk_app_user` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Uploaded Requirements per Application
CREATE TABLE IF NOT EXISTS `application_documents` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `application_id` INT UNSIGNED NOT NULL,
  `requirement_key` VARCHAR(60) NOT NULL,
  `requirement_label` VARCHAR(160) NOT NULL,
  `original_filename` VARCHAR(255) NOT NULL,
  `stored_filename` VARCHAR(255) NOT NULL,
  `file_size` INT UNSIGNED NOT NULL DEFAULT 0,
  `mime_type` VARCHAR(120) NULL,
  `uploaded_by_type` ENUM('applicant', 'staff', 'admin', 'csdb') NOT NULL DEFAULT 'applicant',
  `uploaded_by_user_id` INT UNSIGNED NULL,
  `doc_status` ENUM('pending', 'verified', 'needs_revision') NOT NULL DEFAULT 'pending',
  `review_note` TEXT NULL,
  `uploaded_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_doc_app` (`application_id`),
  CONSTRAINT `fk_doc_app` FOREIGN KEY (`application_id`) REFERENCES `applications` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_doc_user` FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Process History / Audit Logs
CREATE TABLE IF NOT EXISTS `application_logs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `application_id` INT UNSIGNED NULL,
  `user_id` INT UNSIGNED NULL,
  `actor_name` VARCHAR(120) NOT NULL,
  `stage` VARCHAR(60) NOT NULL,
  `action` VARCHAR(120) NOT NULL,
  `remarks` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_log_app` (`application_id`),
  INDEX `idx_log_created` (`created_at`),
  CONSTRAINT `fk_log_app` FOREIGN KEY (`application_id`) REFERENCES `applications` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_log_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB;
