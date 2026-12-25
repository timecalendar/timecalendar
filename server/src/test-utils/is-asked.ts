/** Whether an environment variable asks for something: "0" and "no" do not. */
export const isAsked = (value?: string) => value === "1" || value === "true"
