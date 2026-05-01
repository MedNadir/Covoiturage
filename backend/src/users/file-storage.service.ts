import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class FileStorageService {
  private readonly uploadsDir = path.join(process.cwd(), 'uploads', 'profile-images');

  constructor() {
    // Ensure uploads directory exists
    if (!fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
  }

  /**
   * Save an image file locally
   * Returns the relative path to access the image
   */
  async saveProfileImage(file: Express.Multer.File): Promise<string> {
    // Generate unique filename
    const ext = path.extname(file.originalname);
    const filename = `${randomUUID()}${ext}`;
    const filepath = path.join(this.uploadsDir, filename);

    // Write file
    fs.writeFileSync(filepath, file.buffer);

    // Return relative path for serving
    // Will be served via /uploads/profile-images/{filename}
    return `/uploads/profile-images/${filename}`;
  }

  /**
   * Delete an old profile image
   */
  async deleteProfileImage(imageUrl: string): Promise<void> {
    if (!imageUrl) return;

    try {
      const filename = path.basename(imageUrl);
      const filepath = path.join(this.uploadsDir, filename);

      // Only delete if it's in our uploads directory
      if (filepath.startsWith(this.uploadsDir) && fs.existsSync(filepath)) {
        fs.unlinkSync(filepath);
      }
    } catch (error) {
      console.error('Error deleting profile image:', error);
      // Don't throw, just log
    }
  }

  /**
   * Validate image file
   */
  validateImageFile(file: Express.Multer.File): void {
    if (!file) {
      throw new Error('No file provided');
    }

    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      throw new Error(`File size exceeds maximum of 5MB`);
    }

    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedMimes.includes(file.mimetype)) {
      throw new Error('Invalid image format. Only JPEG, PNG, WebP, and GIF are allowed');
    }
  }
}

