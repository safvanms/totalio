import { act, renderHook } from "@testing-library/react-native";
import { loginSchema } from "@/lib/validation";
import { useZodForm } from "../use-form";

describe("useZodForm", () => {
  it("shows field errors from the shared zod schema and blocks submit", async () => {
    const onValid = jest.fn();
    const { result } = await renderHook(() => useZodForm(loginSchema, { email: "nope", password: "" }));
    await act(async () => {
      await result.current.handleSubmit(onValid)();
    });
    expect(onValid).not.toHaveBeenCalled();
    expect(result.current.errors.email).toBeTruthy();
    expect(result.current.errors.password).toBe("Password is required");
  });

  it("re-validates while typing after the first submit, then submits parsed data", async () => {
    const onValid = jest.fn();
    const { result } = await renderHook(() => useZodForm(loginSchema, { email: "", password: "" }));
    await act(async () => {
      await result.current.handleSubmit(onValid)();
    });
    await act(async () => result.current.field("email").onChangeText("a@b.co"));
    await act(async () => result.current.field("password").onChangeText("secret"));
    expect(result.current.errors.email).toBeUndefined();
    await act(async () => {
      await result.current.handleSubmit(onValid)();
    });
    expect(onValid).toHaveBeenCalledWith(expect.objectContaining({ email: "a@b.co", password: "secret" }));
  });
});
