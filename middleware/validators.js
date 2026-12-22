const Joi = require('joi');

// --- User Schemas ---

const registerSchema = Joi.object({
  name: Joi.string().min(2).max(100).required().messages({
    'string.min': 'Name must be at least 2 characters',
    'any.required': 'Name is required',
  }),
  email: Joi.string().email().required().messages({
    'string.email': 'Please provide a valid email',
    'any.required': 'Email is required',
  }),
  password: Joi.string().min(6).max(100).required().messages({
    'string.min': 'Password must be at least 6 characters',
    'any.required': 'Password is required',
  }),
  phone: Joi.string().pattern(/^[0-9]{10}$/).optional().allow('').messages({
    'string.pattern.base': 'Phone must be a 10-digit number',
  }),
  address: Joi.string().max(500).optional().allow(''),
});

const loginSchema = Joi.object({
  email: Joi.string().email().required().messages({
    'string.email': 'Please provide a valid email',
    'any.required': 'Email is required',
  }),
  password: Joi.string().required().messages({
    'any.required': 'Password is required',
  }),
});

const updateProfileSchema = Joi.object({
  name: Joi.string().min(2).max(100).optional(),
  phone: Joi.string().pattern(/^[0-9]{10}$/).optional().messages({
    'string.pattern.base': 'Phone must be a 10-digit number',
  }),
  address: Joi.string().max(500).optional(),
}).min(1).messages({
  'object.min': 'At least one field is required to update',
});

// --- Product Schemas ---

const productSchema = Joi.object({
  name: Joi.string().min(2).max(200).required().messages({
    'any.required': 'Product name is required',
  }),
  description: Joi.string().max(2000).optional().allow(''),
  price: Joi.number().positive().precision(2).required().messages({
    'number.positive': 'Price must be a positive number',
    'any.required': 'Price is required',
  }),
  category: Joi.string().min(2).max(50).required().messages({
    'any.required': 'Category is required',
  }),
  stock: Joi.number().integer().min(0).empty('').optional().default(0),
});

const updateProductSchema = Joi.object({
  name: Joi.string().min(2).max(200).optional(),
  description: Joi.string().max(2000).optional().allow(''),
  price: Joi.number().positive().precision(2).optional(),
  category: Joi.string().min(2).max(50).optional(),
  stock: Joi.number().integer().min(0).empty('').optional(),
});

// --- Cart Schemas ---

const addToCartSchema = Joi.object({
  productId: Joi.number().integer().positive().required().messages({
    'any.required': 'Product ID is required',
  }),
  quantity: Joi.number().integer().min(1).required().messages({
    'number.min': 'Quantity must be at least 1',
    'any.required': 'Quantity is required',
  }),
});

const updateCartSchema = Joi.object({
  quantity: Joi.number().integer().min(1).required().messages({
    'number.min': 'Quantity must be at least 1',
    'any.required': 'Quantity is required',
  }),
});

// --- Order Schemas ---

const placeOrderSchema = Joi.object({
  shippingAddress: Joi.string().min(10).max(500).required().messages({
    'string.min': 'Shipping address must be at least 10 characters',
    'any.required': 'Shipping address is required',
  }),
  paymentMethod: Joi.string().valid('cod', 'upi', 'card', 'netbanking').optional().default('cod'),
});

// --- Validation Middleware ---

const validate = (schema) => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, { abortEarly: false });

    if (error) {
      const errors = error.details.map((detail) => detail.message);
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }

    req.body = value;
    next();
  };
};

module.exports = {
  validate,
  registerSchema,
  loginSchema,
  updateProfileSchema,
  productSchema,
  updateProductSchema,
  addToCartSchema,
  updateCartSchema,
  placeOrderSchema,
};

