import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
} from "node:crypto";
import { promisify } from "node:util";
import { ApiError } from "./services.js";

const scryptAsync = promisify(scrypt);
function getSchoolId(user) {
  if (!["admin", "super_admin"].includes(user.role) ||
      typeof user.schoolId !== "string" || !user.schoolId) {
    throw new ApiError(403, "Akun admin belum ditautkan ke sekolah.");
  }
  return user.schoolId;
}

function requirePlatformAdmin(user, superAdminEmail) {
  if (user.role !== "super_admin" ||
      user.email?.toLowerCase() !== superAdminEmail) {
    throw new ApiError(403, "Hanya Super Admin yang dapat mengelola seluruh sekolah.");
  }
}

function assertSchoolActive(user) {
  if (user.schoolIsActive === false) {
    throw new ApiError(409, "Sekolah nonaktif. Aktifkan kembali sekolah sebelum mengubah datanya.");
  }
}

export function createAdminService(model, {
  superAdminEmail = "",
  notifyEmail = "",
  publicAppUrl = "",
  emailNotificationsEnabled = false,
  sendEmail = async () => { throw new Error("Email service is not configured."); },
} = {}) {
  async function notify({ to, subject, text }, label) {
    if (!to) {
      console.error(`${label} email notification skipped: recipient is not configured.`);
      return false;
    }
    if (!emailNotificationsEnabled) {
      console.error(`${label} email notification skipped: email service is not configured.`);
      return false;
    }
    try {
      await sendEmail({ to, subject, text });
      return true;
    } catch (error) {
      console.error(`${label} email notification failed:`, error);
      return false;
    }
  }

  return {
    async scopeAdmin(user, requestedSchoolId) {
      if (user.role === "admin") {
        if (!user.schoolId) {
          throw new ApiError(403, "Admin Sekolah belum ditautkan ke sekolah.");
        }
        if (requestedSchoolId && requestedSchoolId !== user.schoolId) {
          throw new ApiError(403, "Admin sekolah hanya dapat mengakses sekolahnya sendiri.");
        }
        const school = await model.getSchool(user.schoolId);
        if (!school) throw new ApiError(404, "Sekolah tidak ditemukan.");
        return { ...user, schoolName: school.name, schoolIsActive: school.isActive };
      }
      requirePlatformAdmin(user, superAdminEmail);
      if (typeof requestedSchoolId !== "string" || !requestedSchoolId) {
        throw new ApiError(400, "Pilih sekolah yang akan dikelola.");
      }
      const school = await model.getSchool(requestedSchoolId);
      if (!school) throw new ApiError(404, "Sekolah tidak ditemukan.");
      return {
        ...user,
        schoolId: school.id,
        schoolName: school.name,
        schoolIsActive: school.isActive,
      };
    },
    async listSchools(user) {
      if (user.role === "admin") {
        if (!user.schoolId) {
          throw new ApiError(403, "Admin Sekolah belum ditautkan ke sekolah.");
        }
        const school = await model.getSchool(user.schoolId);
        return { schools: school ? [school] : [] };
      }
      requirePlatformAdmin(user, superAdminEmail);
      return { schools: await model.listSchools() };
    },
    async listResults(user, allSchools = false) {
      if (allSchools) {
        requirePlatformAdmin(user, superAdminEmail);
        return { results: await model.listResults(null) };
      }
      return { results: await model.listResults(getSchoolId(user)) };
    },
    async createSchool(user, input) {
      requirePlatformAdmin(user, superAdminEmail);
      const id = typeof input?.id === "string" ? input.id.trim() : "";
      const name = typeof input?.name === "string" ? input.name.trim() : "";
      const address = typeof input?.address === "string" ? input.address.trim() : "";
      const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
      const npsn = typeof input?.npsn === "string" && input.npsn.trim()
        ? input.npsn.trim()
        : null;
      const educationLevel = typeof input?.educationLevel === "string"
        ? input.educationLevel.trim()
        : "";
      const phone = typeof input?.phone === "string" ? input.phone.trim() : "";
      const city = typeof input?.city === "string" ? input.city.trim() : "";
      const province = typeof input?.province === "string" ? input.province.trim() : "";
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 80) {
        throw new ApiError(400, "Kode sekolah hanya boleh berisi huruf kecil, angka, dan tanda hubung.");
      }
      if (name.length < 2 || name.length > 160 || address.length > 500 ||
          email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
          (npsn && !/^\d{8}$/.test(npsn)) || educationLevel.length > 80 ||
          phone.length > 40 || city.length > 120 || province.length > 120) {
        throw new ApiError(400, "Nama, alamat, atau email sekolah tidak valid.");
      }
      try {
        return { school: await model.createSchool({
          id, name, address, email, npsn, educationLevel, phone, city, province,
        }) };
      } catch (error) {
        if (error.code === "23505") throw new ApiError(409, "Kode, NPSN, atau nama sekolah tersebut sudah digunakan.");
        throw error;
      }
    },
    async updatePlatformSchool(user, schoolId, input) {
      requirePlatformAdmin(user, superAdminEmail);
      const name = typeof input?.name === "string" ? input.name.trim() : "";
      const address = typeof input?.address === "string" ? input.address.trim() : "";
      const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
      const npsn = typeof input?.npsn === "string" && input.npsn.trim()
        ? input.npsn.trim()
        : null;
      const educationLevel = typeof input?.educationLevel === "string"
        ? input.educationLevel.trim()
        : "";
      const phone = typeof input?.phone === "string" ? input.phone.trim() : "";
      const city = typeof input?.city === "string" ? input.city.trim() : "";
      const province = typeof input?.province === "string" ? input.province.trim() : "";
      if (name.length < 2 || name.length > 160 || address.length > 500 ||
          email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
          (npsn && !/^\d{8}$/.test(npsn)) || educationLevel.length > 80 ||
          phone.length > 40 || city.length > 120 || province.length > 120 ||
          typeof input?.isActive !== "boolean") {
        throw new ApiError(400, "Data sekolah tidak valid.");
      }
      try {
        const school = await model.updateSchool(schoolId, {
          name, address, email, npsn, educationLevel, phone, city, province,
          isActive: input.isActive,
        });
        if (!school) throw new ApiError(404, "Sekolah tidak ditemukan.");
        return { school };
      } catch (error) {
        if (error.code === "23505") throw new ApiError(409, "Nama atau NPSN sekolah tersebut sudah digunakan.");
        throw error;
      }
    },
    async createSchoolApplication(input) {
      const fields = {
        schoolName: [input?.schoolName, 2, 160],
        educationLevel: [input?.educationLevel, 2, 80],
        address: [input?.address, 5, 500],
        city: [input?.city, 2, 120],
        province: [input?.province, 2, 120],
        officialEmail: [input?.officialEmail, 3, 254],
        schoolPhone: [input?.schoolPhone, 7, 40],
        representativeName: [input?.representativeName, 2, 120],
        representativePosition: [input?.representativePosition, 2, 120],
        representativeEmail: [input?.representativeEmail, 3, 254],
        representativePhone: [input?.representativePhone, 7, 40],
        message: [input?.message ?? "", 0, 1000],
      };
      for (const [field, [value, minimum, maximum]] of Object.entries(fields)) {
        if (typeof value !== "string" || value.trim().length < minimum ||
            value.trim().length > maximum) {
          throw new ApiError(400, `Data ${field} tidak valid.`);
        }
      }
      if (!/^\d{8}$/.test(input.npsn ?? "")) {
        throw new ApiError(400, "NPSN harus terdiri dari 8 angka.");
      }
      for (const field of ["officialEmail", "representativeEmail"]) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input[field].trim())) {
          throw new ApiError(400, `Alamat ${field} tidak valid.`);
        }
      }
      for (const field of ["schoolPhone", "representativePhone"]) {
        if (input[field].replace(/\D/g, "").length < 7) {
          throw new ApiError(400, `Nomor ${field} tidak valid.`);
        }
      }
      const normalized = Object.fromEntries(
        Object.entries(input).filter(([key]) => Object.hasOwn(fields, key))
          .map(([key, value]) => [key, value.trim()]),
      );
      try {
        const application = await model.createSchoolApplication({
          id: randomUUID(),
          ...normalized,
          npsn: input.npsn,
          officialEmail: normalized.officialEmail.toLowerCase(),
          representativeEmail: normalized.representativeEmail.toLowerCase(),
        });
        const notificationSent = await notify({
          to: notifyEmail || superAdminEmail,
          subject: `Pengajuan sekolah baru: ${application.schoolName}`,
          text: [
            "Sekolah baru mengajukan penggunaan NSolve-Tech.",
            `Nama sekolah: ${application.schoolName}`,
            `NPSN: ${application.npsn}`,
            `Penanggung jawab: ${application.representativeName}`,
            `Email: ${application.representativeEmail}`,
            `Tanggal: ${new Date(application.submittedAt).toISOString()}`,
            `Dashboard Super Admin: ${publicAppUrl}/admin/pengajuan-sekolah`,
          ].join("\n"),
        }, "School application");
        return { application, notificationSent };
      } catch (error) {
        if (error.code === "23505" || error.message === "SCHOOL_NPSN_EXISTS") {
          throw new ApiError(409, "NPSN sudah terdaftar atau sedang menunggu verifikasi.");
        }
        throw error;
      }
    },
    async listSchoolApplications(user) {
      requirePlatformAdmin(user, superAdminEmail);
      return { applications: await model.listSchoolApplications() };
    },
    async getSchoolApplication(user, applicationId) {
      requirePlatformAdmin(user, superAdminEmail);
      const application = await model.getSchoolApplication(applicationId);
      if (!application) throw new ApiError(404, "Pengajuan sekolah tidak ditemukan.");
      return { application };
    },
    async reviewSchoolApplication(user, applicationId, input) {
      requirePlatformAdmin(user, superAdminEmail);
      const status = input?.status;
      const rejectionReason = typeof input?.rejectionReason === "string"
        ? input.rejectionReason.trim()
        : "";
      if (!["in_review", "rejected"].includes(status) ||
          (status === "rejected" && (rejectionReason.length < 3 || rejectionReason.length > 1000)) ||
          (status === "in_review" && rejectionReason)) {
        throw new ApiError(400, "Status atau alasan keputusan tidak valid.");
      }
      const application = await model.updateSchoolApplication(applicationId, {
        status, reviewerId: user.id, rejectionReason,
      });
      if (!application) {
        const existing = await model.getSchoolApplication(applicationId);
        if (!existing) throw new ApiError(404, "Pengajuan sekolah tidak ditemukan.");
        throw new ApiError(409, "Pengajuan sudah diputuskan dan tidak dapat diubah.");
      }
      return { application };
    },
    async approveSchoolApplication(user, applicationId) {
      requirePlatformAdmin(user, superAdminEmail);
      const application = await model.getSchoolApplication(applicationId);
      if (!application) throw new ApiError(404, "Pengajuan sekolah tidak ditemukan.");
      if (!["pending", "in_review"].includes(application.status)) {
        throw new ApiError(409, "Pengajuan sudah diputuskan.");
      }
      const slug = application.schoolName.normalize("NFKD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 55) || "sekolah";
      const schoolId = `${slug}-${application.npsn}`;
      const inviteToken = randomBytes(32).toString("base64url");
      const inviteTokenHash = createHash("sha256").update(inviteToken).digest("hex");
      const passwordSalt = randomBytes(16).toString("hex");
      const initialPassword = randomBytes(32).toString("base64url");
      const passwordHash = Buffer.from(
        await scryptAsync(initialPassword, passwordSalt, 64),
      ).toString("hex");
      let approval;
      try {
        approval = await model.approveSchoolApplication({
          applicationId,
          schoolId,
          adminId: randomUUID(),
          passwordSalt,
          passwordHash,
          inviteTokenHash,
          inviteExpiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
          reviewerId: user.id,
        });
      } catch (error) {
        if (error.message === "APPLICATION_NOT_FOUND") {
          throw new ApiError(404, "Pengajuan sekolah tidak ditemukan.");
        }
        if (error.message === "APPLICATION_NOT_REVIEWABLE") {
          throw new ApiError(409, "Pengajuan sudah diputuskan.");
        }
        if (error.message === "SCHOOL_NPSN_EXISTS" || error.code === "23505") {
          throw new ApiError(409, "NPSN atau email penanggung jawab sudah digunakan.");
        }
        throw error;
      }
      const inviteUrl = `${publicAppUrl}/setup-admin?token=${encodeURIComponent(inviteToken)}`;
      const notificationSent = await notify({
        to: approval.adminEmail,
        subject: `Persetujuan sekolah ${approval.schoolName}`,
        text: [
          `Pengajuan ${approval.schoolName} telah disetujui.`,
          "Akun Admin Sekolah telah disiapkan. Gunakan tautan berikut untuk membuat kata sandi:",
          inviteUrl,
          "Tautan berlaku selama 72 jam dan hanya dapat digunakan satu kali.",
        ].join("\n\n"),
      }, "School approval");
      return { school: approval.school, notificationSent };
    },
    async acceptSchoolAdminInvite(input) {
      const token = typeof input?.token === "string" ? input.token.trim() : "";
      const password = input?.password;
      if (!/^[A-Za-z0-9_-]{40,100}$/.test(token) ||
          typeof password !== "string" || password.length < 12 ||
          password.length > 128) {
        throw new ApiError(400, "Tautan atau kata sandi tidak valid.");
      }
      const passwordSalt = randomBytes(16).toString("hex");
      const passwordHash = Buffer.from(
        await scryptAsync(password, passwordSalt, 64),
      ).toString("hex");
      const accepted = await model.acceptSchoolAdminInvite({
        tokenHash: createHash("sha256").update(token).digest("hex"),
        passwordSalt,
        passwordHash,
        acceptedAt: new Date(),
      });
      if (!accepted) throw new ApiError(410, "Tautan undangan tidak valid, telah digunakan, atau sudah kedaluwarsa.");
      return { accepted: true };
    },
    async resendSchoolAdminInvite(user, applicationId) {
      requirePlatformAdmin(user, superAdminEmail);
      const inviteToken = randomBytes(32).toString("base64url");
      const invite = await model.rotateSchoolAdminInvite({
        applicationId,
        tokenHash: createHash("sha256").update(inviteToken).digest("hex"),
        expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
      });
      if (!invite) throw new ApiError(404, "Undangan Admin Sekolah tidak ditemukan.");
      if (invite.accepted) throw new ApiError(409, "Undangan sudah digunakan untuk mengaktifkan akun.");
      const inviteUrl = `${publicAppUrl}/setup-admin?token=${encodeURIComponent(inviteToken)}`;
      const notificationSent = await notify({
        to: invite.email,
        subject: `Aktivasi Admin Sekolah ${invite.schoolName}`,
        text: [
          `Gunakan tautan berikut untuk mengaktifkan akun Admin Sekolah ${invite.schoolName}:`,
          inviteUrl,
          "Tautan berlaku selama 72 jam dan hanya dapat digunakan satu kali.",
        ].join("\n\n"),
      }, "School admin invitation");
      return { notificationSent };
    },
    async deleteSchool(user, schoolId) {
      requirePlatformAdmin(user, superAdminEmail);
      const result = await model.deleteSchool(schoolId);
      if (result.notFound) throw new ApiError(404, "Sekolah tidak ditemukan.");
      return { deleted: true };
    },
    async listTeacherAssignments(user) {
      return model.listTeacherAssignments(getSchoolId(user));
    },
    async setTeacherClasses(user, teacherId, input) {
      assertSchoolActive(user);
      if (!Array.isArray(input?.classIds) ||
          input.classIds.length > 100 ||
          input.classIds.some((id) => typeof id !== "string" || !id)) {
        throw new ApiError(400, "Daftar kelas yang diajarkan tidak valid.");
      }
      try {
        return await model.setTeacherClasses(getSchoolId(user), teacherId, input.classIds);
      } catch (error) {
        if (error.message === "TEACHER_NOT_FOUND") {
          throw new ApiError(404, "Guru tidak ditemukan di sekolah ini.");
        }
        if (error.message === "CLASS_INVALID") {
          throw new ApiError(400, "Satu atau beberapa kelas tidak tersedia di sekolah ini.");
        }
        throw error;
      }
    },
    async listExamActivity(user, { examId, offset = 0, limit = 1000, overviewOnly = false } = {}) {
      const schoolId = getSchoolId(user);
      if (examId !== undefined && (typeof examId !== "string" || !examId)) {
        throw new ApiError(400, "Ujian aktivitas tidak valid.");
      }
      if (!Number.isInteger(offset) || offset < 0 ||
          !Number.isInteger(limit) || limit < 1 || limit > 1000) {
        throw new ApiError(400, "Pagination aktivitas tidak valid.");
      }
      const [activityPage, sessions] = await Promise.all([
        overviewOnly
          ? Promise.resolve({ events: [], hasMore: false })
          : model.listExamActivity(schoolId, { examId: examId ?? null, offset, limit }),
        model.listActiveExamSessions(schoolId),
      ]);
      return { ...activityPage, sessions };
    },
    async deleteExamActivityEvent(user, eventId) {
      if (typeof eventId !== "string" || !eventId) {
        throw new ApiError(400, "ID aktivitas tidak valid.");
      }
      if (!await model.deleteExamActivityEvent(getSchoolId(user), eventId)) {
        throw new ApiError(404, "Aktivitas tidak ditemukan di sekolah ini.");
      }
      return { deleted: 1 };
    },
    async deleteExamActivity(user, examId, studentId) {
      if (typeof examId !== "string" || !examId ||
          (studentId !== undefined && (typeof studentId !== "string" || !studentId))) {
        throw new ApiError(400, "Pilihan aktivitas tidak valid.");
      }
      const deleted = await model.deleteExamActivity(
        getSchoolId(user), examId, studentId ?? null,
      );
      if (deleted === null) throw new ApiError(404, "Ujian tidak ditemukan di sekolah ini.");
      return { deleted };
    },
    async listUsers(user, role) {
      if (role !== undefined && !["student", "teacher", "admin"].includes(role)) {
        throw new ApiError(400, "Filter role tidak valid.");
      }
      return { users: await model.listUsers(getSchoolId(user), role) };
    },
    async createUser(user, input) {
      const schoolId = getSchoolId(user);
      assertSchoolActive(user);
      if (!input || !["student", "teacher", "admin"].includes(input.role)) {
        throw new ApiError(400, "Role akun baru tidak valid.");
      }
      if (typeof input.fullName !== "string" || input.fullName.trim().length < 2 ||
          input.fullName.trim().length > 120 ||
          typeof input.email !== "string" || input.email.trim().length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
        throw new ApiError(400, "Nama atau alamat email tidak valid.");
      }
      if (input.role === "teacher" &&
          (typeof input.subject !== "string" || input.subject.trim().length < 2 ||
            input.subject.trim().length > 100)) {
        throw new ApiError(400, "Mata pelajaran guru wajib dipilih.");
      }
      const classIds = input.classIds ?? [];
      if (!Array.isArray(classIds) || classIds.length > 100 ||
          classIds.some((id) => typeof id !== "string" || !id)) {
        throw new ApiError(400, "Daftar kelas guru tidak valid.");
      }
      if (input.role === "student" &&
          (typeof input.classId !== "string" || !input.classId)) {
        throw new ApiError(400, "Pilih kelas untuk akun siswa.");
      }
      if (typeof input.password !== "string" || input.password.length < 1 ||
          input.password.length > 128) {
        throw new ApiError(400, "Kata sandi wajib diisi dan maksimal 128 karakter.");
      }
      const passwordSalt = randomBytes(16).toString("hex");
      const passwordHash = Buffer.from(
        await scryptAsync(input.password, passwordSalt, 64),
      ).toString("hex");
      try {
        const account = await model.createUser(schoolId, {
          fullName: input.fullName.trim(),
          email: input.email.trim().toLowerCase(),
          role: input.role,
          classId: input.role === "student" ? input.classId : null,
          subject: input.role === "teacher" ? input.subject.trim() : null,
          positionTitle: typeof input.positionTitle === "string" &&
            input.positionTitle.trim()
            ? input.positionTitle.trim().slice(0, 120)
            : "Guru",
          classIds: input.role === "teacher" ? classIds : [],
          passwordSalt,
          passwordHash,
        });
        return { user: account };
      } catch (error) {
        if (error.code === "23505") throw new ApiError(409, "Email tersebut sudah digunakan.");
        if (error.message === "CLASS_INVALID") {
          throw new ApiError(400, "Kelas yang dipilih tidak tersedia di sekolah ini.");
        }
        if (error.message === "SCHOOL_NOT_FOUND") {
          throw new ApiError(404, "Sekolah tidak ditemukan.");
        }
        if (error.message === "SCHOOL_NOT_AVAILABLE") {
          throw new ApiError(409, "Sekolah tidak aktif atau tidak tersedia.");
        }
        throw error;
      }
    },
    async resetPassword(user, userId, input) {
      const schoolId = getSchoolId(user);
      assertSchoolActive(user);
      if (user.id === userId) {
        throw new ApiError(409, "Gunakan halaman Profil untuk mengubah kata sandi sendiri.");
      }
      if (typeof input?.password !== "string" || input.password.length < 1 ||
          input.password.length > 128) {
        throw new ApiError(400, "Kata sandi wajib diisi dan maksimal 128 karakter.");
      }
      const passwordSalt = randomBytes(16).toString("hex");
      const passwordHash = Buffer.from(
        await scryptAsync(input.password, passwordSalt, 64),
      ).toString("hex");
      const reset = await model.resetUserPassword(schoolId, userId, {
        passwordSalt,
        passwordHash,
        actorId: user.id,
        actorName: user.fullName,
      });
      if (!reset) {
        throw new ApiError(404, "Pengguna tidak ditemukan di sekolah ini.");
      }
      return { resetAt: reset.resetAt };
    },
    async listPasswordResetLogs(user, userId) {
      if (typeof userId !== "string" || !userId) {
        throw new ApiError(400, "ID pengguna tidak valid.");
      }
      return { logs: await model.listPasswordResetLogs(getSchoolId(user), userId) };
    },
    async updateUser(user, userId, input) {
      const schoolId = getSchoolId(user);
      assertSchoolActive(user);
      if (!input || (input.role !== undefined &&
          !["student", "teacher", "admin"].includes(input.role)) ||
          (input.isActive !== undefined && typeof input.isActive !== "boolean")) {
        throw new ApiError(400, "Perubahan akun tidak valid.");
      }
      if (user.id === userId && input.role && input.role !== "admin") {
        throw new ApiError(409, "Admin tidak dapat mengubah role akun sendiri.");
      }
      const fullName = input.fullName;
      const email = input.email;
      if (fullName !== undefined && (typeof fullName !== "string" ||
          fullName.trim().length < 2 || fullName.trim().length > 120)) {
        throw new ApiError(400, "Nama harus terdiri dari 2 sampai 120 karakter.");
      }
      if (email !== undefined && (typeof email !== "string" || email.trim().length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
        throw new ApiError(400, "Alamat email tidak valid.");
      }
      if (input.classId !== undefined &&
          (typeof input.classId !== "string" || !input.classId)) {
        throw new ApiError(400, "Kelas siswa tidak valid.");
      }
      if (input.classIds !== undefined &&
          (!Array.isArray(input.classIds) ||
            input.classIds.some((id) => typeof id !== "string" || !id))) {
        throw new ApiError(400, "Daftar kelas guru tidak valid.");
      }
      if (input.subject !== undefined &&
          (typeof input.subject !== "string" || !input.subject.trim() || input.subject.length > 100)) {
        throw new ApiError(400, "Mata pelajaran guru tidak valid.");
      }
      try {
        await model.updateUser(schoolId, userId, {
          ...input,
          ...(fullName !== undefined ? { fullName: fullName.trim() } : {}),
          ...(email !== undefined ? { email: email.trim().toLowerCase() } : {}),
        });
        return { user: (await model.listUsers(schoolId)).find((item) => item.id === userId) ?? null };
      } catch (error) {
        const messages = {
          USER_NOT_FOUND: [404, "Pengguna tidak ditemukan di sekolah ini."],
          CLASS_INVALID: [400, "Kelas tidak tersedia di sekolah ini."],
          CLASS_REQUIRED: [400, "Pilih kelas saat mengubah role menjadi siswa."],
        };
        if (messages[error.message]) {
          const [status, message] = messages[error.message];
          throw new ApiError(status, message);
        }
        if (error.code === "23505") throw new ApiError(409, "Email tersebut sudah digunakan.");
        throw error;
      }
    },
    async deleteUser(user, userId) {
      assertSchoolActive(user);
      if (user.id === userId) throw new ApiError(409, "Admin tidak dapat menghapus akunnya sendiri.");
      try {
        if (!await model.deleteUser(getSchoolId(user), userId)) {
          throw new ApiError(404, "Pengguna tidak ditemukan di sekolah ini.");
        }
        return { deleted: true };
      } catch (error) {
        if (error.code === "23503") {
          throw new ApiError(409, "Akun tidak dapat dihapus karena masih memiliki data terkait yang belum dapat dibersihkan.");
        }
        throw error;
      }
    },
    async listExams(user) {
      return { exams: await model.listExams(getSchoolId(user)) };
    },
    async updateExamToken(user, examId, input) {
      const code = typeof input?.code === "string" ? input.code.trim().toUpperCase() : "";
      if (!/^[A-Z]{3}\d{2}[#@!]$/.test(code)) {
        throw new ApiError(400, "Token harus berformat tiga huruf, dua angka, dan satu simbol.");
      }
      try {
        const exam = await model.updateExamToken(getSchoolId(user), examId, code);
        if (!exam) throw new ApiError(404, "Ujian tidak ditemukan atau belum dipublish.");
        return { exam };
      } catch (error) {
        if (error.message === "EXAM_TOKEN_TAKEN" || error.code === "23505") {
          throw new ApiError(409, "Token tersebut sudah digunakan ujian lain.");
        }
        throw error;
      }
    },
    async listClasses(user) {
      return { classes: await model.listClasses(getSchoolId(user)) };
    },
    async saveClass(user, classId, input) {
      assertSchoolActive(user);
      const name = typeof input?.name === "string" ? input.name.trim() : "";
      if (name.length < 1 || name.length > 60 ||
          typeof input?.gradeLevel !== "string" ||
          !["X", "XI", "XII"].includes(input.gradeLevel) ||
          (input.isActive !== undefined && typeof input.isActive !== "boolean")) {
        throw new ApiError(400, "Nama kelas dan jenjang tidak valid.");
      }
      try {
        const saved = await model.saveClass(getSchoolId(user), classId, {
          name,
          gradeLevel: input.gradeLevel,
          isActive: input.isActive,
        });
        if (!saved) throw new ApiError(404, "Kelas tidak ditemukan di sekolah ini.");
        return { class: saved };
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (error.code === "23505") throw new ApiError(409, "Nama kelas tersebut sudah digunakan.");
        throw error;
      }
    },
    async saveClasses(user, input) {
      assertSchoolActive(user);
      if (!Array.isArray(input?.classes) || input.classes.length < 1 ||
          input.classes.length > 100) {
        throw new ApiError(400, "Tambahkan 1 sampai 100 kelas.");
      }
      const names = new Set();
      const classes = input.classes.map((item) => {
        const name = typeof item?.name === "string" ? item.name.trim() : "";
        if (name.length < 1 || name.length > 60 ||
            typeof item?.gradeLevel !== "string" ||
            !["X", "XI", "XII"].includes(item.gradeLevel)) {
          throw new ApiError(400, "Nama kelas atau jenjang tidak valid.");
        }
        const normalizedName = name.toLocaleLowerCase("id-ID");
        if (names.has(normalizedName)) {
          throw new ApiError(400, "Nama kelas tidak boleh berulang dalam satu pengajuan.");
        }
        names.add(normalizedName);
        return { name, gradeLevel: item.gradeLevel };
      });
      try {
        return { classes: await model.saveClasses(getSchoolId(user), classes) };
      } catch (error) {
        if (error.code === "23505") {
          throw new ApiError(409, "Satu atau beberapa nama kelas sudah digunakan di sekolah ini.");
        }
        throw error;
      }
    },
    async updateClassActive(user, classId, input) {
      assertSchoolActive(user);
      if (typeof input?.isActive !== "boolean") {
        throw new ApiError(400, "Status kelas tidak valid.");
      }
      const schoolClass = await model.updateClassActive(
        getSchoolId(user), classId, input.isActive,
      );
      if (!schoolClass) throw new ApiError(404, "Kelas tidak ditemukan di sekolah ini.");
      return { class: schoolClass };
    },
    async deleteClass(user, classId) {
      assertSchoolActive(user);
      if (!await model.deleteClass(getSchoolId(user), classId)) {
        throw new ApiError(404, "Kelas tidak ditemukan.");
      }
      return { deleted: true };
    },
    async listSubjects(user) {
      return { subjects: await model.listSubjects(getSchoolId(user)) };
    },
    async saveSubject(user, subjectId, input) {
      assertSchoolActive(user);
      if (typeof input?.name !== "string" || input.name.trim().length < 2 ||
          input.name.trim().length > 100) {
        throw new ApiError(400, "Nama mata pelajaran tidak valid.");
      }
      try {
        return { subject: await model.saveSubject(getSchoolId(user), subjectId, input.name.trim()) };
      } catch (error) {
        if (error.code === "23505") throw new ApiError(409, "Mata pelajaran tersebut sudah tersedia.");
        throw error;
      }
    },
    async deleteSubject(user, subjectId) {
      assertSchoolActive(user);
      try {
        if (!await model.deleteSubject(getSchoolId(user), subjectId)) {
          throw new ApiError(404, "Mata pelajaran tidak ditemukan.");
        }
        return { deleted: true };
      } catch (error) {
        if (error.code === "23503") {
          throw new ApiError(409, "Mata pelajaran tidak dapat dihapus karena masih memiliki data terkait yang belum dapat dibersihkan.");
        }
        throw error;
      }
    },
    async getSchool(user) {
      const school = await model.getSchool(getSchoolId(user));
      if (!school) throw new ApiError(404, "Sekolah tidak ditemukan.");
      return { school };
    },
    async updateSchool(user, input) {
      if (typeof input?.name !== "string" || input.name.trim().length < 2 ||
          input.name.trim().length > 160) {
        throw new ApiError(400, "Nama sekolah tidak valid.");
      }
      try {
        const current = await model.getSchool(getSchoolId(user));
        if (!current) throw new ApiError(404, "Sekolah tidak ditemukan.");
        return { school: await model.updateSchool(getSchoolId(user), {
          name: input.name.trim(),
          address: current.address,
          email: current.email,
          isActive: current.isActive,
          npsn: current.npsn,
          educationLevel: current.educationLevel,
          phone: current.phone,
          city: current.city,
          province: current.province,
        }) };
      } catch (error) {
        if (error.code === "23505") throw new ApiError(409, "Nama sekolah tersebut sudah digunakan.");
        throw error;
      }
    },
    async updateProfile(user, input) {
      if (typeof input?.fullName !== "string" || input.fullName.trim().length < 2 ||
          input.fullName.trim().length > 120 ||
          typeof input?.email !== "string" ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
        throw new ApiError(400, "Nama atau alamat email tidak valid.");
      }
      if (user.role === "super_admin" &&
          input.email.trim().toLowerCase() !== superAdminEmail) {
        throw new ApiError(409, "Email Super Admin ditetapkan melalui konfigurasi dan tidak dapat diubah dari profil.");
      }
      const changingPassword = input.newPassword !== undefined ||
        input.confirmPassword !== undefined;
      if (changingPassword &&
          (typeof input.newPassword !== "string" || input.newPassword.length < 1 ||
            input.newPassword.length > 128 ||
            input.confirmPassword !== input.newPassword)) {
        throw new ApiError(400, "Kata sandi baru wajib diisi, maksimal 128 karakter, dan konfirmasinya harus sama.");
      }
      const passwordSalt = changingPassword
        ? randomBytes(16).toString("hex")
        : null;
      const passwordHash = changingPassword
        ? Buffer.from(await scryptAsync(input.newPassword, passwordSalt, 64)).toString("hex")
        : null;
      try {
        const profile = await model.updateAdminProfile(user.id, {
          fullName: input.fullName.trim(),
          email: input.email.trim().toLowerCase(),
          passwordSalt,
          passwordHash,
        });
        if (!profile) throw new ApiError(404, "Profil admin tidak ditemukan.");
        return { profile };
      } catch (error) {
        if (error.code === "23505") throw new ApiError(409, "Email tersebut sudah digunakan.");
        throw error;
      }
    },
  };
}
