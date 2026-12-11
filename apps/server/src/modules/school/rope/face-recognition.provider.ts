import { Injectable } from "@nestjs/common";

export type FaceRecognitionInput = {
  schoolId: string;
  sessionId: string;
  studentId: string;
  photoFileId: string | null;
};

/**
 * 人脸识别抽象（spec 20 第 4.2 节）：现阶段默认人工核对实现，
 * photo_face 只留档不自动识别；接入真实服务前必须先校验监护人授权状态。
 */
@Injectable()
export class FaceRecognitionProvider {
  async confirm(input: FaceRecognitionInput) {
    return {
      provider: "manual" as const,
      schoolId: input.schoolId,
      sessionId: input.sessionId,
      studentId: input.studentId,
      photoFileId: input.photoFileId,
    };
  }
}
