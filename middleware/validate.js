import { ObjectId } from "mongodb";

const isHexId = (value) =>
  typeof value === "string" && /^[0-9a-fA-F]{24}$/.test(value);

export const id = (req, res, next) => {
  if (isHexId(req.params.id)) return next();

  res.status(400).json({
    message: "The id is not valid. An id must be a 24 character hex string.",
  });
};

const rules = {
  text: {
    isValid: (value) => typeof value === "string" && value.trim() !== "",
    clean: (value) => value.trim(),
    message: "must be a non-empty string",
  },
  objectId: {
    isValid: isHexId,
    clean: (value) => ObjectId.createFromHexString(value),
    message: "must be a 24 character hex string",
  },
  positiveNumber: {
    isValid: (value) => Number.isFinite(value) && value > 0,
    message: "must be a number greater than 0",
  },
  boolean: {
    isValid: (value) => typeof value === "boolean",
    message: "must be true or false",
  },
};

const oneOf = (...options) => ({
  isValid: (value) => options.includes(value),
  message: `must be ${options.join(" or ")}`,
});

const employeeFields = {
  job_title: oneOf("Warehouse Worker", "Warehouse Manager"),
  first_name: rules.text,
  last_name: rules.text,
  warehouse_assigned: rules.objectId,
  wage: rules.positiveNumber,
  wage_type: oneOf("Hourly", "Salary"),
  active: rules.boolean,
};

const checkBody = (name, fields, body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      error: {
        message: `The ${name} must be sent as a JSON object with the header Content-Type: application/json.`,
      },
    };
  }

  const doc = {};
  const errors = {};

  for (const [field, rule] of Object.entries(fields)) {
    const value = body[field];
    if (value === undefined || value === null) {
      errors[field] = `${field} is required`;
    } else if (!rule.isValid(value)) {
      errors[field] = `${field} ${rule.message}`;
    } else {
      doc[field] = rule.clean ? rule.clean(value) : value;
    }
  }

  if (Object.keys(errors).length) {
    return {
      error: { message: `The ${name} has missing or invalid fields.`, errors },
    };
  }

  return { doc };
};

export const employee = (req, res, next) => {
  const { doc, error } = checkBody("employee", employeeFields, req.body);
  if (error) return res.status(400).json(error);

  req.body = doc;
  next();
};
