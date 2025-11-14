// Environment Variable Validator

export interface ValidationResult {
  valid: boolean;
  missing: string[];
  warnings: string[];
}

export class EnvValidator {
  /**
   * Validate required environment variables
   */
  static validate(env: Env): ValidationResult {
    const missing: string[] = [];
    const warnings: string[] = [];

    // Required for basic operation
    if (!env.DB) {
      missing.push('DB (D1 Database binding)');
    }

    if (!env.JOB_MANAGER) {
      missing.push('JOB_MANAGER (Durable Object binding)');
    }

    // Required for OAuth
    if (!env.GOOGLE_CLIENT_ID) {
      missing.push('GOOGLE_CLIENT_ID');
    }

    if (!env.GOOGLE_CLIENT_SECRET) {
      missing.push('GOOGLE_CLIENT_SECRET');
    }

    // Required for Gemini processing
    if (!env.GOOGLE_GEMINI_API_KEY) {
      missing.push('GOOGLE_GEMINI_API_KEY');
    }

    // Optional but recommended for push notifications
    if (!env.VAPID_PUBLIC_KEY) {
      warnings.push('VAPID_PUBLIC_KEY not set - Push notifications will not work');
    }

    if (!env.VAPID_PRIVATE_KEY) {
      warnings.push('VAPID_PRIVATE_KEY not set - Push notifications will not work');
    }

    return {
      valid: missing.length === 0,
      missing,
      warnings,
    };
  }

  /**
   * Get formatted validation report
   */
  static getReport(result: ValidationResult): string {
    if (result.valid && result.warnings.length === 0) {
      return '✅ All environment variables are configured correctly';
    }

    let report = '';

    if (result.missing.length > 0) {
      report += '❌ Missing required environment variables:\n';
      result.missing.forEach((key) => {
        report += `  - ${key}\n`;
      });
    }

    if (result.warnings.length > 0) {
      report += '\n⚠️  Warnings:\n';
      result.warnings.forEach((warning) => {
        report += `  - ${warning}\n`;
      });
    }

    return report;
  }
}
