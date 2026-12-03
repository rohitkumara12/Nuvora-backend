import * as z from 'zod';

// EMAIL VALIDATION
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Please enter a valid email address'));

// PASSWORD VALIDATION
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Password must contain at least 1 uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least 1 lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least 1 number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least 1 special character')
  .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, {
    message: 'Password must not exceed 72 bytes',
  });

// REGISTER
export const registerUserSchema = z.object({
  body: z.object({
    email: emailSchema,
    referralCode: z.string().trim().optional(),
  }),
});

// EMAIL VERIFICATION AND SET PASSWORD
export const verifyEmailSchema = z.object({
  body: z
    .object({
      token: z.string().min(1, 'Verification token is required'),
      password: passwordSchema,
      confirmPassword: z.string().min(1, 'Confirm password is required'),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }),
});

// RESEND VERIFICATION EMAIL
export const resendVerificationSchema = z.object({
  body: z.object({
    email: emailSchema,
  }),
});

// LOGIN
export const loginUserSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required'),
  }),
});

// FORGOT PASSWORD
export const forgotPasswordUserSchema = z.object({
  body: z.object({
    email: emailSchema,
  }),
});

// RESET PASSWORD
export const resetPasswordUserSchema = z.object({
  body: z
    .object({
      token: z.string().min(1, 'Reset token is required'),
      newPassword: passwordSchema,
      confirmPassword: z.string().min(1, 'Confirm password is required'),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }),
});

// CHANGE PASSWORD
export const changePasswordUserSchema = z.object({
  body: z
    .object({
      oldPassword: z.string().min(1, 'Old password is required'),
      newPassword: passwordSchema,
      confirmPassword: z.string().min(1, 'Confirm password is required'),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }),
});

// Google Login
export const googleLoginSchema = z.object({
  body: z.object({
    idToken: z.string().min(1, 'Google ID token is required'),
  }),
});


// TYPES
export type RegisterUserInput = z.infer<typeof registerUserSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
export type LoginUserInput = z.infer<typeof loginUserSchema>;
export type ForgotPasswordUserInput = z.infer<typeof forgotPasswordUserSchema>;
export type ResetPasswordUserInput = z.infer<typeof resetPasswordUserSchema>;
export type ChangePasswordUserInput = z.infer<typeof changePasswordUserSchema>;
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;
