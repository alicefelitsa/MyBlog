import React from "react";
import { Modal } from "@douyinfe/semi-ui";

export default function FormModal({ className = "", ...props }) {
  return (
    <Modal {...props} className={("form-modal " + className).trim()} maskClosable={false} />
  );
}
