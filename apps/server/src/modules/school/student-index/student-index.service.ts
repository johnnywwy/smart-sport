import { Inject, Injectable } from "@nestjs/common";
import type {
  StudentCheckInput,
  StudentCheckResult,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import { StudentIndexRepository } from "./student-index.repository.js";

@Injectable()
export class StudentIndexService {
  constructor(
    @Inject(StudentIndexRepository)
    private readonly repo: StudentIndexRepository,
    @Inject(MemberCredentials)
    private readonly credentials: MemberCredentials,
  ) {}

  async check(
    schoolId: string,
    input: StudentCheckInput,
  ): Promise<StudentCheckResult> {
    const dictItem = await this.repo.findIdType(input.idType);
    if (!dictItem) throw new ApiException(90001);
    if (!dictItem.enabled) throw new ApiException(30014);

    const hash = this.credentials.idCardHash(input.idType, input.idNo);
    const existing = await this.repo.findLatestByHash(hash);
    if (!existing) {
      return { status: "new", schoolName: null };
    }
    const sameSchool =
      existing.schoolId.toLowerCase() === schoolId.toLowerCase();
    if (existing.status === "studying") {
      return {
        status: sameSchool ? "studying_here" : "studying_elsewhere",
        schoolName: existing.schoolName,
      };
    }
    if (existing.status === "graduated" && !sameSchool) {
      return {
        status: "graduated_elsewhere",
        schoolName: existing.schoolName,
      };
    }
    return { status: "new", schoolName: null };
  }
}
